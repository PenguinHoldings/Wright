"""IKEA adapter (IKEA Egypt via Al-Futtaim).

IKEA's storefront search is a public JSON API — the same one the site itself calls:
`https://sik.search.blue.cdtapps.com/{market}/search-result-page?types=PRODUCT&q=...`
(documented by open-source clients, e.g. github.com/vrslev/ikea-api-client). There is no
"list everything" endpoint, so config carries a `queries` list — one search per catalog
category we care about (sofa, coffee table, …). Prices come back in EGP for market eg/en.
"""
from __future__ import annotations

from collections.abc import Iterator

from sourcing.http import PoliteClient
from sourcing.schema import PriceRow, parse_price

SEARCH_BASE = "https://sik.search.blue.cdtapps.com"
PAGE_SIZE = 100


def parse_search(payload: dict, config: dict, query: str) -> list[PriceRow]:
    """Map one search-result-page response to rows. Pure — fed by fixtures in tests.
    Defensive throughout: this API is unversioned and shifts shape occasionally."""
    rows: list[PriceRow] = []
    items = (
        (payload.get("searchResultPage") or {})
        .get("products", {})
        .get("main", {})
        .get("items", [])
    )
    for item in items:
        product = item.get("product") or {}
        url = product.get("pipUrl")
        item_no = product.get("itemNo") or product.get("id")
        if not url or not item_no:
            continue
        sales_price = product.get("salesPrice") or {}
        current = sales_price.get("current") or {}
        previous = (sales_price.get("previous") or {}).get("wholeNumber")
        name = product.get("name", "")
        type_name = product.get("typeName", "")
        rows.append(
            PriceRow(
                retailer=config["id"],
                retailer_sku=str(item_no),
                title=" ".join(p for p in (name, type_name, product.get("itemMeasureReferenceText", "")) if p),
                url=url,
                category=config.get("category", "furniture"),
                price_egp=parse_price(current.get("wholeNumber") or sales_price.get("numeral")),
                compare_at_egp=parse_price(previous),
                brand="IKEA",
                image=product.get("mainImageUrl"),
                availability=None,  # stock is a separate per-store API; not a price concern
                raw_category=query,
            )
        )
    return rows


def fetch(config: dict, http: PoliteClient) -> Iterator[PriceRow]:
    market = config.get("market", "eg/en")
    seen: set[str] = set()  # queries overlap ("sofa" vs "sofa bed") — dedupe by item number
    for query in config.get("queries", []):
        payload = http.get_json(
            f"{SEARCH_BASE}/{market}/search-result-page?types=PRODUCT&q={query}&size={PAGE_SIZE}"
        )
        if not isinstance(payload, dict):
            continue
        for row in parse_search(payload, config, query):
            if row.retailer_sku not in seen:
                seen.add(row.retailer_sku)
                yield row
