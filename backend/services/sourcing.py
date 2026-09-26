"""Sourcing service — turns a scene asset into real, buyable products.

This is the provider seam for the "shoppable scene" feature. Two sources today:

  - **curated**: a hand-picked SKU map (`data/sources.json`), looked up by asset key. The
    map ships empty; the catalog is filled in by hand later. Returns [] until then.
    Curated rows whose URL matches a scraped snapshot (`sourcing/pricebook.py`, refreshed
    via `python -m sourcing.refresh`) get their price/image upgraded to live scraped data.
  - **search**: keyless free web/image search (`ddgs` / DuckDuckGo) built from the asset's
    name + description (items) or material name (surfaces). Lower precision than a paid
    shopping API, and the endpoint rate-limits, so every call is wrapped — a failure returns
    [] rather than a 500, and the frontend caches results hard.

Layer 2 (a self-hosted CLIP reverse-image matcher against a corpus we own) slots in here as
a third branch with the same `ProductMatch` shape — no caller changes. See
research/sourcing-layer.md for the deferral rationale.
"""
from __future__ import annotations

import logging
from typing import Literal

from typing_extensions import TypedDict  # pydantic needs this on Python < 3.12

from config import load_sources
from sourcing import pricebook

log = logging.getLogger("wright.sourcing")

SEARCH_LIMIT = 8


class ProductMatch(TypedDict):
    title: str
    retailer: str
    url: str
    image: str | None
    price: str | None
    source: Literal["curated", "search"]


def curated_matches(asset_key: str) -> list[ProductMatch]:
    """Hand-picked SKUs for this asset, or [] when the asset isn't in the (empty) catalog.
    When a curated row's URL matches a scraped price snapshot (sourcing/pricebook.py),
    the live price/image replace the hand-typed `~EGP` estimate."""
    rows = load_sources().get(asset_key, [])
    out: list[ProductMatch] = []
    for r in rows:
        url = r.get("url")
        if not url:
            continue
        match = ProductMatch(
            title=r.get("title", asset_key),
            retailer=r.get("retailer", _domain(url)),
            url=url,
            image=r.get("image"),
            price=r.get("price"),
            source="curated",
        )
        live = pricebook.find_by_url(url)
        if live and live.get("price_egp") is not None:
            match["price"] = pricebook.format_egp(live["price_egp"])
            match["image"] = match["image"] or live.get("image")
        out.append(match)
    return out


def search_matches(query: str, limit: int = SEARCH_LIMIT) -> list[ProductMatch]:
    """Free image search for `query`, mapped to product cards. Never raises — a search
    failure (rate-limit, network, upstream change) yields [] and the UI degrades to an empty
    state. Image search gives a thumbnail + the page it sits on, which is what a card needs;
    free search carries no structured price, so `price` stays None."""
    query = (query or "").strip()
    if not query:
        return []
    try:
        from ddgs import DDGS

        with DDGS() as ddgs:
            results = list(ddgs.images(query, max_results=limit))
    except Exception as exc:  # noqa: BLE001 — degrade gracefully on any upstream failure
        log.warning("sourcing search failed for %r: %s", query, exc)
        return []

    out: list[ProductMatch] = []
    for r in results:
        page = r.get("url") or r.get("source")
        if not page:
            continue
        out.append(
            ProductMatch(
                title=r.get("title") or query,
                retailer=r.get("source") or _domain(page),
                url=page,
                image=r.get("image") or r.get("thumbnail"),
                price=None,
                source="search",
            )
        )
    return out


def source(
    kind: Literal["item", "material"],
    *,
    asset_key: str | None = None,
    query: str | None = None,
    asset_name: str | None = None,
    asset_description: str | None = None,
) -> dict[str, list[ProductMatch]]:
    """Resolve one selection into `{exact, similar}`.

    Items get both: `exact` = curated SKUs (the intended piece), `similar` = free search off
    the asset's name + description. Surfaces (materials) are free-form strings with no
    catalog, so `exact` is always empty and `similar` carries the search.
    """
    if kind == "item":
        exact = curated_matches(asset_key or "")
        text = " ".join(p for p in (asset_name, asset_description) if p) or (asset_key or "")
        return {"exact": exact, "similar": search_matches(text)}
    return {"exact": [], "similar": search_matches(query or "")}


def _domain(url: str) -> str:
    """Best-effort retailer label from a URL when none was supplied."""
    try:
        host = url.split("//", 1)[-1].split("/", 1)[0]
        return host[4:] if host.startswith("www.") else host
    except Exception:  # noqa: BLE001
        return "shop"
