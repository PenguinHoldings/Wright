"""WooCommerce adapter (Cleopatra Ceramic Store, Shabana Stores).

WooCommerce ships a public, no-auth Store API: `GET /wp-json/wc/store/v1/products
?per_page=100&page=N`. Prices arrive in minor units with a `currency_minor_unit`
divisor. Tile prices on ceramic stores are typically per m² — `unit` comes from config.

A general store is scraped by category instead of whole: `categories` maps a store category id
to a Wright category ({"824": "doors", "1580": "paint"}), and each is fetched on its own.
`base_url` may carry a language path (".../en") for stores that translate their catalogue.
"""
from __future__ import annotations

from collections.abc import Iterator

from sourcing.http import PoliteClient
from sourcing.schema import PriceRow, parse_price

PAGE_SIZE = 100


def parse_products(payload: list, config: dict, category: str | None = None) -> list[PriceRow]:
    """Map one Store-API page to rows. Pure — fed by fixtures in tests."""
    rows: list[PriceRow] = []
    for product in payload:
        url = product.get("permalink")
        if not url:
            continue
        prices = product.get("prices") or {}
        divisor = 10 ** int(prices.get("currency_minor_unit", 2))
        price = parse_price(prices.get("price"))
        regular = parse_price(prices.get("regular_price"))
        # A product sold in versions (a tile's First and Second Choice) carries a price range: the
        # row takes the dearest version, as Shopify rows do, never the cheaper grade or a 0.
        variable = product.get("type") == "variable" or bool(product.get("has_options"))
        top = parse_price((prices.get("price_range") or {}).get("max_amount"))
        if variable and top:
            price, regular = top, None
        if price is not None:
            price /= divisor
        if regular is not None:
            regular /= divisor
        if not price:
            price = None  # a 0 is a hidden price, not a free product
        images = product.get("images") or []
        categories = product.get("categories") or []
        rows.append(
            PriceRow(
                retailer=config["id"],
                retailer_sku=str(product.get("id")),
                title=_strip_tags(product.get("name", "")),
                url=url,
                category=category or config.get("category", "tile"),
                price_egp=price,
                compare_at_egp=regular if regular != price else None,
                unit=config.get("unit", "piece"),
                brand=config.get("brand"),
                image=images[0].get("src") if images else None,
                # A variable product's own stock flag reads "out" even when its versions sell (the
                # page offers "Add to basket"): unknown, not out of stock.
                availability=None if variable else ("in_stock" if product.get("is_in_stock", True) else "out_of_stock"),
                raw_category=categories[0].get("name") if categories else None,
            )
        )
    return rows


def fetch(config: dict, http: PoliteClient) -> Iterator[PriceRow]:
    base = config["base_url"].rstrip("/")
    categories = config.get("categories")
    if not categories:
        yield from _pages(http, f"{base}/wp-json/wc/store/v1/products?per_page={PAGE_SIZE}", config, None)
        return
    seen: set[str] = set()
    for store_id, wright in categories.items():
        for row in _pages(http, f"{base}/wp-json/wc/store/v1/products?per_page={PAGE_SIZE}&category={store_id}", config, wright):
            if row.retailer_sku not in seen:
                seen.add(row.retailer_sku)
                yield row


def _pages(http: PoliteClient, url: str, config: dict, category: str | None) -> Iterator[PriceRow]:
    page = 1
    while True:
        payload = http.get_json(f"{url}&page={page}")
        if not isinstance(payload, list) or not payload:
            return
        yield from parse_products(payload, config, category)
        if len(payload) < PAGE_SIZE:
            return
        page += 1


def _strip_tags(text: str) -> str:
    """WooCommerce product names may carry HTML entities/tags."""
    import html
    import re

    return html.unescape(re.sub(r"<[^>]+>", "", text)).strip()
