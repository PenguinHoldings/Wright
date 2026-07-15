"""WooCommerce adapter (Cleopatra Ceramic Store — cleopatraceramics.store).

WooCommerce ships a public, no-auth Store API: `GET /wp-json/wc/store/v1/products
?per_page=100&page=N`. Prices arrive in minor units with a `currency_minor_unit`
divisor. Tile prices on ceramic stores are typically per m² — `unit` comes from config.
"""
from __future__ import annotations

from collections.abc import Iterator

from sourcing.http import PoliteClient
from sourcing.schema import PriceRow, parse_price

PAGE_SIZE = 100


def parse_products(payload: list, config: dict) -> list[PriceRow]:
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
        if price is not None:
            price /= divisor
        if regular is not None:
            regular /= divisor
        images = product.get("images") or []
        categories = product.get("categories") or []
        rows.append(
            PriceRow(
                retailer=config["id"],
                retailer_sku=str(product.get("id")),
                title=_strip_tags(product.get("name", "")),
                url=url,
                category=config.get("category", "tile"),
                price_egp=price,
                compare_at_egp=regular if regular != price else None,
                unit=config.get("unit", "piece"),
                brand=config.get("brand"),
                image=images[0].get("src") if images else None,
                availability="in_stock" if product.get("is_in_stock", True) else "out_of_stock",
                raw_category=categories[0].get("name") if categories else None,
            )
        )
    return rows


def fetch(config: dict, http: PoliteClient) -> Iterator[PriceRow]:
    base = config["base_url"].rstrip("/")
    page = 1
    while True:
        payload = http.get_json(f"{base}/wp-json/wc/store/v1/products?per_page={PAGE_SIZE}&page={page}")
        if not isinstance(payload, list) or not payload:
            return
        yield from parse_products(payload, config)
        if len(payload) < PAGE_SIZE:
            return
        page += 1


def _strip_tags(text: str) -> str:
    """WooCommerce product names may carry HTML entities/tags."""
    import html
    import re

    return html.unescape(re.sub(r"<[^>]+>", "", text)).strip()
