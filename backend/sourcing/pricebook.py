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
