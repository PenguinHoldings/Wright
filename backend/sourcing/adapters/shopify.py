"""Shopify adapter (Ariika, and any future Shopify retailer).

Every Shopify storefront exposes `GET /products.json?limit=250&page=N` — full catalog,
no auth, prices in the shop currency (EGP for ariika.com). We emit one row per product,
priced from its cheapest available variant; per-variant granularity isn't worth the noise
for a price book.
"""
from __future__ import annotations

from collections.abc import Iterator

from sourcing.http import PoliteClient
from sourcing.schema import PriceRow, parse_price

PAGE_SIZE = 250


def parse_products(payload: dict, config: dict) -> list[PriceRow]:
    """Map one /products.json page to rows. Pure — fed by fixtures in tests."""
    rows: list[PriceRow] = []
    base = (config.get("base_url") or "").rstrip("/")
    for product in payload.get("products", []):
        handle = product.get("handle")
        variants = product.get("variants") or []
        if not handle or not variants:
            continue
        available = [v for v in variants if v.get("available", True)] or variants
        cheapest = min(available, key=lambda v: parse_price(v.get("price")) or float("inf"))
        images = product.get("images") or []
        rows.append(
            PriceRow(
                retailer=config["id"],
                retailer_sku=str(product.get("id", handle)),
                title=product.get("title", handle),
                url=f"{base}/products/{handle}",
                category=config.get("category", "furniture"),
                price_egp=parse_price(cheapest.get("price")),
                compare_at_egp=parse_price(cheapest.get("compare_at_price")),
                brand=product.get("vendor"),
                image=images[0].get("src") if images else None,
                availability="in_stock" if any(v.get("available") for v in variants) else "out_of_stock",
                raw_category=product.get("product_type") or None,
            )
        )
    return rows


def fetch(config: dict, http: PoliteClient) -> Iterator[PriceRow]:
    base = config["base_url"].rstrip("/")
    page = 1
    while True:
        payload = http.get_json(f"{base}/products.json?limit={PAGE_SIZE}&page={page}")
        if not isinstance(payload, dict):
            return
        rows = parse_products(payload, config)
        yield from rows
        if len(payload.get("products", [])) < PAGE_SIZE:
            return
        page += 1
