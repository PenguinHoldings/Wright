"""Sitemap + JSON-LD adapter (Mazloum's PrestaShop, El Sallab's Magento).

The generic fallback for server-rendered stores without a clean JSON API: walk the
sitemap for product URLs, fetch each page, and read the schema.org `Product` block that
both PrestaShop and Magento emit as `<script type="application/ld+json">`. Slowest
adapter by construction (one request per product) — cap runs with `max_products` and
lean on the polite client's rate limit.

Config keys: `base_url`; optional `sitemap_url` (default {base}/sitemap.xml),
`url_include` (regex a product URL must match), `max_products`.
"""
from __future__ import annotations

import json
import logging
import re
from collections.abc import Iterator

from sourcing.http import PoliteClient
from sourcing.schema import PriceRow, parse_price

log = logging.getLogger("wright.sourcing.jsonld")

LOC_RE = re.compile(r"<loc>\s*(.*?)\s*</loc>", re.IGNORECASE | re.DOTALL)
LDJSON_RE = re.compile(
    r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
    re.IGNORECASE | re.DOTALL,
)


def parse_sitemap(xml: str) -> list[str]:
    """All <loc> URLs — works for both urlset and sitemapindex documents."""
    return [m.group(1) for m in LOC_RE.finditer(xml)]


def parse_product_page(html_text: str, url: str, config: dict) -> PriceRow | None:
    """Extract the schema.org Product from a page's JSON-LD blocks. Pure — fixture-tested.
    Returns None when the page carries no Product block (category page, article, …)."""
    for match in LDJSON_RE.finditer(html_text):
        try:
            data = json.loads(match.group(1).strip())
        except ValueError:
            continue
        for node in _product_nodes(data):
            offer = _first_offer(node.get("offers"))
            image = node.get("image")
            if isinstance(image, list):
                image = image[0] if image else None
            if isinstance(image, dict):
                image = image.get("url")
            brand = node.get("brand")
            if isinstance(brand, dict):
                brand = brand.get("name")
            availability = str(offer.get("availability", ""))
            return PriceRow(
                retailer=config["id"],
                retailer_sku=str(node.get("sku") or node.get("mpn") or node.get("productID") or url),
                title=str(node.get("name", "")).strip(),
                url=url,
                category=config.get("category", "materials"),
                price_egp=parse_price(offer.get("price") or offer.get("lowPrice")),
                unit=config.get("unit", "piece"),
                brand=brand if isinstance(brand, str) else None,
                image=image if isinstance(image, str) else None,
                availability=(
                    "in_stock" if "InStock" in availability
                    else "out_of_stock" if "OutOfStock" in availability
                    else None
                ),
            )
    return None


def fetch(config: dict, http: PoliteClient) -> Iterator[PriceRow]:
    base = config["base_url"].rstrip("/")
    include = re.compile(config["url_include"]) if config.get("url_include") else None
    max_products = int(config.get("max_products", 5000))

    urls, queue = [], [config.get("sitemap_url") or f"{base}/sitemap.xml"]
    while queue:
        resp = http.get(queue.pop(0))
        if resp is None:
            continue
        for loc in parse_sitemap(resp.text):
            # Nested sitemap indexes point at more .xml files; everything else is a page.
            (queue if loc.endswith(".xml") else urls).append(loc)

    kept = [u for u in urls if include is None or include.search(u)][:max_products]
    log.info("%s: %d sitemap URLs, %d after filter", config["id"], len(urls), len(kept))
    for url in kept:
        resp = http.get(url)
        if resp is None:
            continue
        row = parse_product_page(resp.text, url, config)
        if row is not None:
            yield row


def _product_nodes(data: object) -> Iterator[dict]:
    """Yield every {"@type": "Product"} node in a JSON-LD document — top-level object,
    list, or @graph container."""
    if isinstance(data, list):
        for entry in data:
            yield from _product_nodes(entry)
    elif isinstance(data, dict):
        node_type = data.get("@type")
        types = node_type if isinstance(node_type, list) else [node_type]
        if "Product" in types:
            yield data
        yield from _product_nodes(data.get("@graph", []))


def _first_offer(offers: object) -> dict:
    if isinstance(offers, list):
        return offers[0] if offers and isinstance(offers[0], dict) else {}
    return offers if isinstance(offers, dict) else {}
