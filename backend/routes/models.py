"""GET /api/models/ikea/{item}.glb — IKEA's own 3D model of a product, via our origin; and
GET /api/models/library/{id}.glb — a CC0 Poly Haven scan, packed into a GLB (see below).

IKEA serves the files without CORS headers, so browsers can't load them directly. We fetch
on first use and cache on local disk (ephemeral on the host — a restart just refetches).
Only the ids the catalog knows are served, so this is not an open proxy.
"""
import json
import logging
import re
from functools import lru_cache
from pathlib import Path

import httpx
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

router = APIRouter(prefix="/api/models")
log = logging.getLogger("wright.models")

BACKEND = Path(__file__).resolve().parent.parent
CACHE = BACKEND / ".cache" / "models" / "ikea"
ITEM = re.compile(r"^\d{8}$")
MAX_BYTES = 15 * 1024 * 1024
HEADERS = {"Cache-Control": "public, max-age=2592000, immutable"}


MODELS_FILE = BACKEND / "data" / "prices" / "ikea_eg_models.json"

# Textures are most of a model's download (the shapes arrive Draco-compressed). Furniture keeps
# 1024 px; decoration — a plant, a vase, a bowl, seen small — 512 px (services/glb_slim.py).
SLIM_CACHE = BACKEND / ".cache" / "models" / "slim"
FURNITURE_SIDE = 1024
DECOR_SIDE = 512
DECOR = re.compile(r"plant|vase|bowl|book|candle|tray|jug|pot", re.I)


def _slimmed(path: Path, max_side: int) -> Path:
    """The same model with its textures capped at `max_side`, made once and kept beside the cache."""
    out = SLIM_CACHE / str(max_side) / path.name
    try:
        if not out.exists() or out.stat().st_mtime < path.stat().st_mtime:
            from services.glb_slim import slim

            out.parent.mkdir(parents=True, exist_ok=True)
            tmp = out.with_suffix(".part")
            tmp.write_bytes(slim(path.read_bytes(), max_side))
            tmp.replace(out)
        return out
    except Exception as exc:  # noqa: BLE001 — never fail a model over its diet
        log.warning("slim %s: %s", path.name, exc)
        return path


@lru_cache(maxsize=4)
def _load(mtime: float) -> dict[str, str]:
    items = json.loads(MODELS_FILE.read_text(encoding="utf-8")).get("items", {})
    return {k: v["model_url"] for k, v in items.items() if v.get("model_url")}


def _known() -> dict[str, str]:
    """item → IKEA model URL, from the offline enrichment (sourcing/ikea_models.py). Re-read
    when the file changes, so a refresh never needs a restart."""
    if not MODELS_FILE.exists():
        return {}
    return _load(MODELS_FILE.stat().st_mtime)


@router.get("/ikea/{item}.glb")
def ikea_model(item: str) -> FileResponse:
    url = _known().get(item) if ITEM.match(item) else None
    if not url:
        raise HTTPException(status_code=404, detail="model not found")
    path = CACHE / f"{item}.glb"
    if not path.exists():
        try:
            resp = httpx.get(url, timeout=30, follow_redirects=True)
            resp.raise_for_status()
        except httpx.HTTPError as exc:
            log.warning("ikea model %s: %s", item, exc)
            raise HTTPException(status_code=502, detail="model unavailable") from exc
        if len(resp.content) > MAX_BYTES or not resp.content.startswith(b"glTF"):
            raise HTTPException(status_code=502, detail="model unavailable")
        CACHE.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".part")
        tmp.write_bytes(resp.content)
        tmp.replace(path)
    return FileResponse(_slimmed(path, FURNITURE_SIDE), media_type="model/gltf-binary", headers=HEADERS)


# ─── The model library: CC0 Poly Haven scans (scripts/library.mjs) ──────────────────────────
#
# GET /api/models/library/{id}.glb — Poly Haven ships glTF as a .gltf, a .bin and textures; we
# fetch the 1k set once, pack it into a single GLB and cache it. Only whitelisted ids.

LIBRARY_FILE = BACKEND / "data" / "library_models.json"
LIBRARY_CACHE = BACKEND / ".cache" / "models" / "library"
# Baked for phones (scripts/library-optimize.mjs: simplified, Draco, WebP) — served first.
LIBRARY_BAKED = BACKEND / "data" / "library"
LIBRARY_ID = re.compile(r"^[A-Za-z0-9_]{2,64}$")
POLYHAVEN = "https://dl.polyhaven.org/"


@lru_cache(maxsize=4)
def _load_library(mtime: float) -> dict[str, dict]:
    return json.loads(LIBRARY_FILE.read_text(encoding="utf-8"))


def _library() -> dict[str, dict]:
    if not LIBRARY_FILE.exists():
        return {}
    return _load_library(LIBRARY_FILE.stat().st_mtime)


def _pad(data: bytes, fill: bytes) -> bytes:
    return data + fill * ((4 - len(data) % 4) % 4)


def pack_glb(gltf: dict, files: dict[str, bytes]) -> bytes:
    """A .gltf with external buffers and images → one self-contained GLB."""
    gltf = json.loads(json.dumps(gltf))
    blob = bytearray()
    offsets = []
    for buf in gltf.get("buffers", []):
        offsets.append(len(blob))
        blob += _pad(files[buf["uri"]], b"\x00")
    for view in gltf.get("bufferViews", []):
        view["byteOffset"] = view.get("byteOffset", 0) + offsets[view.get("buffer", 0)]
        view["buffer"] = 0
    for image in gltf.get("images", []):
        uri = image.pop("uri", None)
        if uri is None:
            continue
        data = files[uri]
        gltf["bufferViews"].append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)})
        image["bufferView"] = len(gltf["bufferViews"]) - 1
        image["mimeType"] = "image/png" if uri.lower().endswith(".png") else "image/jpeg"
        blob = bytearray(_pad(bytes(blob) + data, b"\x00"))
    gltf["buffers"] = [{"byteLength": len(blob)}]
    body = _pad(json.dumps(gltf, separators=(",", ":")).encode(), b" ")
    total = 12 + 8 + len(body) + 8 + len(blob)
    out = bytearray(b"glTF") + (2).to_bytes(4, "little") + total.to_bytes(4, "little")
    out += len(body).to_bytes(4, "little") + b"JSON" + body
    out += len(blob).to_bytes(4, "little") + b"BIN\x00" + bytes(blob)
    return bytes(out)


# ─── Generated models: a product's shape from its photograph (scripts/mesh/generate.py) ──────────
#
# GET /api/models/library/gen_<product>_<rrggbb><m>.glb — one untextured mesh per product, at its
# real size; the colour and the kind of material (f fabric, w wood, m metal, s stone, l leather)
# are in the id, because the same product is shown in each look's colours. Tinted on first use.

GENERATED = BACKEND / "data" / "generated"
# Web copies of the same meshes (scripts/mesh/web.mjs), served first.
GENERATED_WEB = BACKEND / "data" / "generated-web"
GENERATED_CACHE = BACKEND / ".cache" / "models" / "generated"
GENERATED_ID = re.compile(r"^(gen_[a-z0-9_]{2,48}?)_([0-9a-f]{6})([fwmsl])$")
SURFACE = {"f": (0.95, 0.0), "w": (0.55, 0.0), "m": (0.35, 1.0), "s": (0.5, 0.0), "l": (0.6, 0.0)}


def tint_glb(data: bytes, colour: str, roughness: float, metallic: float) -> bytes:
    """A GLB in this colour (sRGB hex): its main part if it has parts, else all of it."""
    if data[:4] != b"glTF":
        raise ValueError("not a GLB")
    size = int.from_bytes(data[12:16], "little")
    gltf = json.loads(data[20:20 + size])
    rest = data[20 + size:]
    linear = [((int(colour[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 if int(colour[i:i + 2], 16) / 255 > 0.04045
              else int(colour[i:i + 2], 16) / 255 / 12.92 for i in (0, 2, 4)]
    factor = {"baseColorFactor": [round(c, 4) for c in linear] + [1], "roughnessFactor": roughness, "metallicFactor": metallic}
    main = next((m for m in gltf.get("materials", []) if m.get("name") == "part0"), None)
    if main is not None:
        # A model painted from its photograph (scripts/mesh/paint.py): its main part takes the colour
        # asked for; the other parts — legs, a frame, a top — keep the product's own.
        main["pbrMetallicRoughness"] = factor
    else:
        gltf["materials"] = [{"name": "wright", "pbrMetallicRoughness": factor}]
        gltf.pop("textures", None)
        gltf.pop("images", None)
        gltf.pop("samplers", None)
        for mesh in gltf.get("meshes", []):
            for prim in mesh.get("primitives", []):
                prim["material"] = 0
                prim.get("attributes", {}).pop("COLOR_0", None)
    body = _pad(json.dumps(gltf, separators=(",", ":")).encode(), b" ")
    total = 12 + 8 + len(body) + len(rest)
    return b"glTF" + (2).to_bytes(4, "little") + total.to_bytes(4, "little") + len(body).to_bytes(4, "little") + b"JSON" + body + rest


def generated_model(model: str) -> FileResponse:
    m = GENERATED_ID.match(model)
    name = f"{m.group(1) if m else model}.glb"
    # The web copy (Draco, WebP: about a quarter of the size) when it has been made, else the mesh as generated.
    base = GENERATED_WEB / name if (GENERATED_WEB / name).exists() else GENERATED / name
    if not base.exists():
        raise HTTPException(status_code=404, detail="model not found")
    if not m:
        return FileResponse(base, media_type="model/gltf-binary", headers=HEADERS)
    path = GENERATED_CACHE / f"{model}.glb"
    if not path.exists() or path.stat().st_mtime < base.stat().st_mtime:
        GENERATED_CACHE.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".part")
        tmp.write_bytes(tint_glb(base.read_bytes(), m.group(2), *SURFACE[m.group(3)]))
        tmp.replace(path)
    return FileResponse(path, media_type="model/gltf-binary", headers=HEADERS)


@router.get("/library/{model}.glb")
def library_model(model: str) -> FileResponse:
    if model.startswith("gen_") and LIBRARY_ID.match(model):
        return generated_model(model)
    spec = _library().get(model) if LIBRARY_ID.match(model) else None
    if not spec:
        raise HTTPException(status_code=404, detail="model not found")
    baked = LIBRARY_BAKED / f"{model}.glb"
    if baked.exists():
        return FileResponse(_slimmed(baked, DECOR_SIDE if DECOR.search(model) else FURNITURE_SIDE), media_type="model/gltf-binary", headers=HEADERS)
    if not spec.get("gltf"):  # a model we built ourselves (scripts/sanitary.mjs) exists only baked
        raise HTTPException(status_code=404, detail="model not found")
    path = LIBRARY_CACHE / f"{model}.glb"
    if not path.exists():
        urls = [spec["gltf"], *spec.get("files", {}).values()]
        if not all(u.startswith(POLYHAVEN) for u in urls):
            raise HTTPException(status_code=404, detail="model not found")
        try:
            gltf = httpx.get(spec["gltf"], timeout=30, follow_redirects=True)
            gltf.raise_for_status()
            files = {}
            for rel, url in spec.get("files", {}).items():
                r = httpx.get(url, timeout=60, follow_redirects=True)
                r.raise_for_status()
                files[rel] = r.content
            glb = pack_glb(gltf.json(), files)
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            log.warning("library model %s: %s", model, exc)
            raise HTTPException(status_code=502, detail="model unavailable") from exc
        if len(glb) > 3 * MAX_BYTES:
            raise HTTPException(status_code=502, detail="model unavailable")
        LIBRARY_CACHE.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".part")
        tmp.write_bytes(glb)
        tmp.replace(path)
    return FileResponse(path, media_type="model/gltf-binary", headers=HEADERS)
