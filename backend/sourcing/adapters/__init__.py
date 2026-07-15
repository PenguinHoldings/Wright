"""Adapter registry — one adapter per e-commerce platform, reused across retailers.

Each adapter module exposes `fetch(config, http) -> Iterator[PriceRow]` plus pure
`parse_*` functions that turn one already-fetched payload into rows (that split is what
lets the tests run offline on fixtures).
"""
from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import TYPE_CHECKING

from . import ikea, jsonld, shopify, woocommerce

if TYPE_CHECKING:
    from sourcing.http import PoliteClient
    from sourcing.schema import PriceRow

ADAPTERS: dict[str, Callable[[dict, "PoliteClient"], Iterator["PriceRow"]]] = {
    "shopify": shopify.fetch,
    "woocommerce": woocommerce.fetch,
    "ikea": ikea.fetch,
    "jsonld": jsonld.fetch,
}
