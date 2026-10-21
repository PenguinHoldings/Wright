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
    # Products sold in several versions (a rug in four sizes): each version's label, price, stock
    # and size in metres when the label carries one. `price_egp` is then the dearest version in
    # stock, never the cheapest: a 90×60 cm sample must not price a 200×300 cm rug.
    variants: list[dict] | None = None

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


def parse_size(label: str | None) -> tuple[float, float] | None:
    """A size in a variant label ("200 x 300 cm", "160×230", "90  x 60 cm") as (w, d) in metres,
    larger side first. None when the label carries no size (a colour, "Default")."""
    if not label:
        return None
    import re

    m = re.search(r"(\d{2,3}(?:[.,]\d+)?)\s*[x×X*]\s*(\d{2,3}(?:[.,]\d+)?)\s*(cm)?", label)
    if not m:
        return None
    a, b = (float(g.replace(",", ".")) / 100 for g in m.group(1, 2))
    return (max(a, b), min(a, b))
