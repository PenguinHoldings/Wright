"""On-demand 3D asset generation — catalog product photo → placeable GLB via SAM 3D.

Turns a scraped retailer product (image URL + name + category) into a real asset:
Meta's SAM 3D Objects (hosted on FAL, ~$0.02/generation) reconstructs a textured GLB
from the single product photo, the file lands in `frontend/public/assets/`, and an
entry is appended to `data/assets.json` so the Resolver can place it immediately.

Economics guardrail: generation is keyed by a slug of the product name and CACHED —
an asset that already exists is returned for free, so each SKU costs at most one
generation ever. Real product dimensions should be passed when known; otherwise
category defaults keep the scale plausible until dims scraping lands (the viewport
scales the mesh to catalog dims per-axis, so dims are the single source of truth).
"""
import json
import re
import unicodedata

import os

import fal_client
import httpx

from config import DATA_DIR, load_assets

SAM3D_MODEL = os.environ.get("FAL_SAM3D_MODEL", "fal-ai/sam-3/3d-objects")
# FAL's published price per SAM 3D generation (USD) — surfaced in API responses so the
# UI can show an honest cost disclaimer next to the generate button. Env-overridable so a
# price change is a config edit, not a code change.
SAM3D_COST_USD = float(os.environ.get("FAL_SAM3D_COST_USD", "0.02"))

ASSETS_JSON = DATA_DIR / "assets.json"
# The dev server serves frontend/public/; backend and frontend are sibling dirs.
GLB_DIR = DATA_DIR.parent.parent / "frontend" / "public" / "assets"

# Fallback dims (metres, width/depth/height) when the caller has no real spec — keyed by
# substring match on the (scraped, free-form) category. Replace with scraped dims when
# the sourcing pipeline captures them.
CATEGORY_DIMS: list[tuple[str, dict]] = [
    ("sofa", {"width": 2.2, "depth": 0.95, "height": 0.85}),
    ("couch", {"width": 2.2, "depth": 0.95, "height": 0.85}),
    ("armchair", {"width": 0.85, "depth": 0.85, "height": 0.9}),
    ("chair", {"width": 0.6, "depth": 0.6, "height": 0.9}),
    ("stool", {"width": 0.45, "depth": 0.45, "height": 0.65}),
    ("bed", {"width": 1.7, "depth": 2.1, "height": 1.0}),
    ("mattress", {"width": 1.6, "depth": 2.0, "height": 0.3}),
    ("wardrobe", {"width": 1.5, "depth": 0.6, "height": 2.1}),
    ("dresser", {"width": 1.2, "depth": 0.5, "height": 0.8}),
    ("desk", {"width": 1.2, "depth": 0.6, "height": 0.75}),
    ("table", {"width": 1.2, "depth": 0.7, "height": 0.6}),
    ("shelf", {"width": 1.0, "depth": 0.4, "height": 1.8}),
    ("bookcase", {"width": 1.0, "depth": 0.4, "height": 1.8}),
    ("lamp", {"width": 0.4, "depth": 0.4, "height": 1.5}),
    ("light", {"width": 0.4, "depth": 0.4, "height": 0.5}),
    ("rug", {"width": 2.0, "depth": 1.4, "height": 0.02}),
    ("carpet", {"width": 2.0, "depth": 1.4, "height": 0.02}),
    ("mirror", {"width": 0.7, "depth": 0.05, "height": 1.2}),
    ("pouf", {"width": 0.6, "depth": 0.6, "height": 0.4}),
]
DEFAULT_DIMS = {"width": 1.0, "depth": 0.6, "height": 0.9}


def _slugify(text: str, max_len: int = 48) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")
    return text[:max_len].rstrip("_") or "item"


def default_dims(category: str, title: str = "") -> dict:
    hay = f"{category} {title}".lower()
    for needle, dims in CATEGORY_DIMS:
        if needle in hay:
            return dict(dims)
    return dict(DEFAULT_DIMS)


def _find_glb_url(result) -> str | None:
    """Pull the GLB mesh URL out of the FAL result. Observed shape (2026-07): a
    `model_glb` file dict; scan defensively in case the schema evolves."""
    if isinstance(result, dict):
        v = result.get("model_glb")
        if isinstance(v, dict) and isinstance(v.get("url"), str):
            return v["url"]
    # Generic sweep: any nested dict with a .glb URL.
    stack = [result]
    while stack:
        node = stack.pop()
        if isinstance(node, dict):
            url = node.get("url")
            if isinstance(url, str) and ".glb" in url.lower():
                return url
            stack.extend(node.values())
        elif isinstance(node, list):
            stack.extend(node)
    return None


def _singularize(word: str) -> str:
    return word[:-1] if word.endswith("s") and not word.endswith("ss") and len(word) > 3 else word


def _segmentation_prompts(prompt: str | None, category: str, name: str) -> list[str]:
    """SAM 3D's text segmenter wants a plain singular noun phrase ('lamp', 'floor lamp');
    raw scraped categories ('Floor Lamps') and empty prompts both fail with 'no masks'.
    Build a fallback chain from most to least specific, deduped in order."""
    cands: list[str] = []
    if prompt:
        cands.append(prompt.strip().lower())
    cat_words = [w for w in re.split(r"[^a-z0-9]+", category.lower()) if w]
    if cat_words:
        cands.append(" ".join(cat_words[:-1] + [_singularize(cat_words[-1])]))
        cands.append(_singularize(cat_words[-1]))
    name_words = [w for w in re.split(r"[^a-z0-9]+", name.lower()) if w]
    if name_words:
        cands.append(_singularize(name_words[-1]))
    cands.append("furniture")
    seen: set[str] = set()
    return [c for c in cands if c and not (c in seen or seen.add(c))]


def generate_asset(
    image_url: str,
    name: str,
    category: str,
    dimensions: dict | None = None,
    prompt: str | None = None,
) -> dict:
    """Generate (or return the cached) asset for a catalog product. Returns
    {asset, cached, cost_usd}; raises ValueError with a human message on failure."""
    cat_slug = _slugify(category or "item", 24)
    key = f"{cat_slug}.{_slugify(name)}"
    dims = dimensions or default_dims(category, name)

    assets = load_assets()
    existing = next((a for a in assets if a["key"] == key), None)
    if existing and (GLB_DIR / existing["glb_url"].split("/")[-1]).exists():
        return {"asset": existing, "cached": True, "cost_usd": 0.0}

    result = None
    last_err: Exception | None = None
    for seg_prompt in _segmentation_prompts(prompt, category, name):
        try:
            result = fal_client.subscribe(
                SAM3D_MODEL,
                arguments={"image_url": image_url, "prompt": seg_prompt},
            )
            break
        except Exception as e:  # "no masks" → try the next, coarser prompt
            last_err = e
            if "no masks" not in str(e).lower():
                raise
    if result is None:
        raise ValueError(f"SAM 3D found no object in the product photo ({last_err})")
    glb_url = _find_glb_url(result)
    if not glb_url:
        raise ValueError(f"SAM 3D returned no GLB mesh (keys: {list(result) if isinstance(result, dict) else type(result).__name__})")

    filename = f"{_slugify(name)}.glb"
    GLB_DIR.mkdir(parents=True, exist_ok=True)
    with httpx.stream("GET", glb_url, timeout=120, follow_redirects=True) as resp:
        resp.raise_for_status()
        with open(GLB_DIR / filename, "wb") as f:
            for chunk in resp.iter_bytes():
                f.write(chunk)

    entry = {
        "key": key,
        "name": name,
        "category": cat_slug,
        "profile_tags": [],
        "glb_url": f"/assets/{filename}",
        "dimensions": dims,
        "description": f"{name} — generated from the retailer product photo (SAM 3D)",
        "generated": True,
    }
    assets = [a for a in assets if a["key"] != key] + [entry]
    ASSETS_JSON.write_text(json.dumps(assets, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return {"asset": entry, "cached": False, "cost_usd": SAM3D_COST_USD}
