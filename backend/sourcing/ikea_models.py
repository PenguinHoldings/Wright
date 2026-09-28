"""IKEA 3D models + measurements (offline enrichment of the IKEA Egypt snapshot).

IKEA's product pages show a "View in 3D" model served by the same web API the site calls
(`rotera`). For each IKEA row in a furniture category we record the product's real
measurements and whether a model exists, so the catalog can place the actual product at its
true size. The GLB itself is fetched lazily by `routes/models.py` and cached.

    python -m sourcing.ikea_models            # all rows missing from the cache
    python -m sourcing.ikea_models --limit 20

⚠ The models are IKEA's assets, used here to show IKEA products that link back to IKEA.
Get IKEA's permission before scaling this beyond a prototype.
"""
from __future__ import annotations

import argparse
import json
import logging
from datetime import datetime, timezone
from pathlib import Path

from sourcing.http import PoliteClient

log = logging.getLogger("wright.sourcing.ikea_models")

DATA = Path(__file__).resolve().parent.parent / "data" / "prices"
SNAPSHOT = DATA / "ikea_eg.json"
OUT = DATA / "ikea_eg_models.json"

API = "https://web-api.ikea.com/eg/en/rotera/data/model/{item}/"
# The public client id IKEA's own product page sends with these requests.
CLIENT_ID = "4863e7d2-1428-4324-890b-ae5dede24fc6"

# Snapshot categories that map to catalog furniture slots.
CATEGORIES = {
    "sofa", "armchair", "coffee table", "side table", "rug", "dining table", "dining chair",
    "sideboard", "pendant lamp", "floor lamp", "mirror", "tv bench", "bed frame", "wardrobe",
    "desk", "bookcase", "table lamp",
}

HEIGHT = ("height", "height incl back cshns", "max height", "total height", "height backrest",
          "thickness", "pile thickness")


def _dims(v: dict[str, float], category: str | None) -> dict | None:
    """Footprint (w across the front, d front-to-back) and height, in metres."""
    width = v.get("width") or v.get("bed width")
    length = v.get("length") or v.get("bed length")
    if "depth" in v and (width or length):
        w, d = width or length, v["depth"]
    elif width and length:
        # Beds: width is across the headboard. Rugs/tables: the long side faces the room.
        w, d = (width, length) if category == "bed frame" else (max(width, length), min(width, length))
    elif "diameter" in v:
        w = d = v["diameter"]
    else:
        return None
    h = next((v[n] for n in HEIGHT if n in v), None)
    return {"w": round(w, 3), "d": round(d, 3), "h": round(h, 3) if h else None}


def parse_model(payload: object, category: str | None = None) -> dict | None:
    """rotera model payload → {model_url, dims: {w, d, h} in metres, raw}. Pure."""
    if not isinstance(payload, dict):
        return None
    values: dict[str, float] = {}
    for m in payload.get("measurements") or []:
        try:
            values[str(m["measurementType"]).lower()] = float(m["value"]) / 1000
        except (KeyError, TypeError, ValueError):
            continue
    url = payload.get("modelUrl")
    if not isinstance(url, str) or not url.startswith("https://"):
        url = None
    return {"model_url": url, "dims": _dims(values, category), "raw": values}


def load_cache() -> dict:
    if OUT.exists():
        return json.loads(OUT.read_text(encoding="utf-8"))
    return {"fetched_at": None, "items": {}}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--refetch", action="store_true")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    rows = json.loads(SNAPSHOT.read_text(encoding="utf-8"))["rows"]
    category = {r["retailer_sku"]: r.get("raw_category") for r in rows}
    todo = sorted(sku for sku, c in category.items() if c in CATEGORIES)
    cache = load_cache()
    items: dict = cache["items"]
    for sku, entry in items.items():  # re-derive dims from stored measurements (parser changes)
        if entry.get("raw"):
            entry["dims"] = _dims(entry["raw"], category.get(sku))
    if not args.refetch:
        todo = [sku for sku in todo if sku not in items]
    if args.limit:
        todo = todo[: args.limit]
    log.info("ikea models: %d to fetch (%d cached)", len(todo), len(items))

    with PoliteClient(min_interval=0.8) as http:
        for i, sku in enumerate(todo, 1):
            payload = http.get_json(API.format(item=sku), headers={"X-Client-Id": CLIENT_ID})
            items[sku] = parse_model(payload, category[sku]) or {"model_url": None, "dims": None, "raw": {}}
            if i % 25 == 0 or i == len(todo):
                cache["fetched_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
                OUT.write_text(json.dumps(cache, indent=1, sort_keys=True), encoding="utf-8")
                with_model = sum(1 for v in items.values() if v.get("model_url"))
                log.info("  %d/%d — %d with a model", i, len(todo), with_model)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
