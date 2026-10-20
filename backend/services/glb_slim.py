"""Make a GLB lighter to download without touching its shape: re-encode the textures packed in it.

IKEA's models and the library scans arrive Draco-compressed, so what is left to save is in their
textures — often 2048 px JPEGs for a piece seen from across a room. `slim` scales every texture
down to `max_side` and re-encodes it in its own format (WebP stays WebP, JPEG stays JPEG, a PNG
with no transparency becomes… a PNG still: the glTF's texture records are left exactly as they
were, so any loader that read the file before reads it after). A file that would not get smaller,
or that isn't a GLB we understand, is returned unchanged.
"""
from __future__ import annotations

import io
import json
import struct

GLB_MAGIC = b"glTF"
JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942


def _reencode(data: bytes, mime: str, max_side: int, quality: int) -> bytes:
    from PIL import Image

    im = Image.open(io.BytesIO(data))
    im.load()
    w, h = im.size
    scale = min(1.0, max_side / max(w, h))
    if scale >= 1.0:
        return data  # already small enough: encoding it a second time would only cost quality
    im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    out = io.BytesIO()
    if mime == "image/webp":
        im.save(out, "WEBP", quality=quality, method=6)
    elif mime == "image/jpeg":
        im.convert("RGB").save(out, "JPEG", quality=quality, optimize=True, progressive=True)
    elif mime == "image/png":
        im.save(out, "PNG", optimize=True)
    else:
        return data
    new = out.getvalue()
    return new if len(new) < len(data) else data


def slim(glb: bytes, max_side: int = 1024, quality: int = 80) -> bytes:
    """The same model with its textures no larger than `max_side`; unchanged if that saves nothing."""
    try:
        if glb[:4] != GLB_MAGIC or struct.unpack_from("<I", glb, 4)[0] != 2:
            return glb
        n = struct.unpack_from("<I", glb, 12)[0]
        if struct.unpack_from("<I", glb, 16)[0] != JSON_CHUNK:
            return glb
        doc = json.loads(glb[20 : 20 + n])
        at = 20 + n
        if at + 8 > len(glb) or struct.unpack_from("<I", glb, at + 4)[0] != BIN_CHUNK:
            return glb
        m = struct.unpack_from("<I", glb, at)[0]
        binary = glb[at + 8 : at + 8 + m]
        views = doc.get("bufferViews", [])
        images = [i for i in doc.get("images", []) if "bufferView" in i]
        if not images or any(v.get("buffer", 0) != 0 for v in views) or len(doc.get("buffers", [])) != 1:
            return glb
        # Each texture's new bytes, by the view that holds it (a view is one image's, never shared with geometry).
        replace: dict[int, bytes] = {}
        for i in images:
            v = views[i["bufferView"]]
            old = binary[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]]
            new = _reencode(old, i.get("mimeType", ""), max_side, quality)
            if new is not old:
                replace[i["bufferView"]] = new
        if not replace:
            return glb  # nothing to scale down: the file as it came, byte for byte
        # Lay the buffer out again in the same order, each view on a 4-byte boundary.
        out = bytearray()
        for index, v in sorted(enumerate(views), key=lambda x: x[1].get("byteOffset", 0)):
            data = replace.get(index)
            if data is None:
                data = binary[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]]
            out.extend(b"\x00" * (-len(out) % 4))
            v["byteOffset"] = len(out)
            v["byteLength"] = len(data)
            out.extend(data)
        out.extend(b"\x00" * (-len(out) % 4))
        doc["buffers"][0]["byteLength"] = len(out)
        text = json.dumps(doc, separators=(",", ":")).encode("utf-8")
        text += b" " * (-len(text) % 4)
        total = 12 + 8 + len(text) + 8 + len(out)
        new = b"".join([GLB_MAGIC, struct.pack("<II", 2, total), struct.pack("<II", len(text), JSON_CHUNK), text, struct.pack("<II", len(out), BIN_CHUNK), bytes(out)])
        return new if len(new) < len(glb) else glb
    except Exception:  # noqa: BLE001 — a model we can't slim is still a model: serve it as it came
        return glb


def sizes(glb: bytes) -> list[tuple[str, int, int, int]]:
    """(mime, width, height, bytes) of each packed texture — for looking at what a model carries."""
    from PIL import Image

    n = struct.unpack_from("<I", glb, 12)[0]
    doc = json.loads(glb[20 : 20 + n])
    binary = glb[20 + n + 8 :]
    out = []
    for i in doc.get("images", []):
        if "bufferView" not in i:
            continue
        v = doc["bufferViews"][i["bufferView"]]
        data = binary[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]]
        try:
            w, h = Image.open(io.BytesIO(data)).size
        except Exception:  # noqa: BLE001
            w = h = 0
        out.append((i.get("mimeType", "?"), w, h, len(data)))
    return out
