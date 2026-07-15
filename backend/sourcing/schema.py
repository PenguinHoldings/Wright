"""Normalized price row — the one shape every adapter emits and every consumer reads."""
from __future__ import annotations

from dataclasses import asdict, dataclass


@dataclass
class PriceRow:
    retailer: str                      # retailer id from data/retailers.json, e.g. "ariika"
    retailer_sku: str                  # stable id within that retailer (variant/product id)
    title: str
    url: str                           # deep product link — never a search URL
    category: str                      # wright category: furniture | tile | sanitary | lighting | materials
    price_egp: float | None            # None when the page hides price (quote-only)
    compare_at_egp: float | None = None  # pre-discount price when the row is on sale
    unit: str = "piece"                # "piece" | "m2" — tiles/finishes price per m²
    brand: str | None = None
    image: str | None = None
    availability: str | None = None    # "in_stock" | "out_of_stock" | None (unknown)
    raw_category: str | None = None    # the retailer's own category label, for debugging

    def to_dict(self) -> dict:
        return asdict(self)


def parse_price(value: object) -> float | None:
    """Coerce the price shapes retailers emit ("1,234.00 EGP", 1234, "1234") to a float.
    Returns None for anything unparseable — a missing price must never kill a scrape."""
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value)
    cleaned = "".join(ch for ch in text if ch.isdigit() or ch in ".,")
    if not cleaned:
        return None
    # "1.234,56" (EU) vs "1,234.56" (US): whichever separator comes last is the decimal.
    if "," in cleaned and "." in cleaned:
        if cleaned.rfind(",") > cleaned.rfind("."):
            cleaned = cleaned.replace(".", "").replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")
    elif "," in cleaned:
        head, _, tail = cleaned.rpartition(",")
        cleaned = f"{head.replace(',', '')}.{tail}" if len(tail) == 2 else cleaned.replace(",", "")
    try:
        return float(cleaned)
    except ValueError:
        return None
