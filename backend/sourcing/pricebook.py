"""Price book — the read side of the pipeline. Loads `data/prices/*.json` snapshots and
answers lookups for the sourcing service. Snapshots reload per request (same policy as
every `data/` file: edits need no restart); at a few thousand rows JSON parse time is
negligible next to the LLM/search calls on the same path.
"""
from __future__ import annotations

import json
from pathlib import Path
from urllib.parse import urlparse

from config import DATA_DIR

PRICES_DIR = DATA_DIR / "prices"
COLORS_FILE = DATA_DIR / "product-colors.json"

_colors_cache: dict[str, str] | None = None


def _product_colors() -> dict[str, str]:
    """Dominant colour per product photo (image URL → hex), precomputed offline. Lets the Bill
    steer the render toward a bound piece's real colour (B.3) without any runtime vision call.
    Loaded once; missing/torn file just means no colours (rows omit the field)."""
    global _colors_cache
    if _colors_cache is None:
        try:
            data = json.loads(COLORS_FILE.read_text(encoding="utf-8"))
            _colors_cache = data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            _colors_cache = {}
    return _colors_cache


def load_snapshots() -> list[dict]:
    if not PRICES_DIR.exists():
        return []
    snapshots = []
    for path in sorted(PRICES_DIR.glob("*.json")):
        try:
            snapshots.append(json.loads(path.read_text(encoding="utf-8")))
        except ValueError:
            continue  # a torn/corrupt snapshot must never 500 the API
    return snapshots


def catalog() -> dict:
    """Flatten every snapshot into one browsable payload for the frontend Catalog tab:
    per-retailer summaries plus a lean row per product. Read-only; reloads per request like
    every other `data/` file. A price of 0 (out-of-stock rows that drop their price) counts
    as unpriced, matching what the UI renders."""
    retailers: list[dict] = []
    rows: list[dict] = []
    colors = _product_colors()
    for snap in load_snapshots():
        rid = snap.get("retailer", "")
        name = snap.get("retailer_name", rid)
        snap_rows = snap.get("rows", [])
        retailers.append({
            "id": rid,
            "name": name,
            "count": len(snap_rows),
            "priced": sum(1 for r in snap_rows if _priced(r.get("price_egp"))),
            "scraped_at": snap.get("scraped_at"),
        })
        for r in snap_rows:
            rows.append({
                "title": r.get("title", ""),
                "retailer": rid,
                "retailerName": name,
                "category": r.get("raw_category") or r.get("category") or "",
                "price": r.get("price_egp") if _priced(r.get("price_egp")) else None,
                "unit": r.get("unit") or "piece",
                "availability": r.get("availability"),
                "brand": r.get("brand"),
                "image": r.get("image"),
                "url": r.get("url", ""),
                # Dominant colour of the product photo (B.3 render steering); absent when unknown.
                "color": colors.get(r.get("image") or ""),
            })
    return {"retailers": retailers, "rows": rows}


def _priced(value: object) -> bool:
    return isinstance(value, (int, float)) and value > 0


def find_by_url(url: str) -> dict | None:
    """Match a curated row's product URL to a scraped row (host + path, query ignored —
    curated links often carry tracking params)."""
    target = _normalize(url)
    if not target:
        return None
    for snapshot in load_snapshots():
        for row in snapshot.get("rows", []):
            if _normalize(row.get("url", "")) == target:
                return {**row, "scraped_at": snapshot.get("scraped_at")}
    return None


def format_egp(value: float) -> str:
    return f"EGP {value:,.0f}"


def _normalize(url: str) -> str:
    try:
        parsed = urlparse(url)
        host = parsed.netloc.lower().removeprefix("www.")
        return f"{host}{parsed.path.rstrip('/')}"
    except ValueError:
        return ""
