"""GET /api/models/ikea/{item}.glb — IKEA's own 3D model of a product, via our origin.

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
    return FileResponse(path, media_type="model/gltf-binary", headers=HEADERS)
