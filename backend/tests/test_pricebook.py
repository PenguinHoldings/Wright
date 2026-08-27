"""Price book lookups + the curated-row enrichment seam in services/sourcing.py."""
import json

import pytest

import sourcing.pricebook as pricebook
from services.sourcing import curated_matches


@pytest.fixture
def snapshot_dir(tmp_path, monkeypatch):
    prices = tmp_path / "prices"
    prices.mkdir()
    (prices / "ikea_eg.json").write_text(json.dumps({
        "retailer": "ikea_eg",
        "scraped_at": "2026-07-15T09:00:00+00:00",
        "row_count": 1,
        "rows": [{
            "retailer": "ikea_eg",
            "retailer_sku": "79030571",
            "title": "SÖDERHAMN 3-seat sofa",
            "url": "https://www.ikea.com/eg/en/p/soederhamn-3-seat-sofa-s79030571/",
            "category": "furniture",
            "price_egp": 41500.0,
            "image": "https://www.ikea.com/eg/en/images/products/soederhamn.jpg"
        }]
    }), encoding="utf-8")
    monkeypatch.setattr(pricebook, "PRICES_DIR", prices)
    return prices


def test_find_by_url_ignores_query_and_www(snapshot_dir):
    hit = pricebook.find_by_url("https://ikea.com/eg/en/p/soederhamn-3-seat-sofa-s79030571/?utm_source=wright")
    assert hit is not None
    assert hit["price_egp"] == 41500.0
    assert hit["scraped_at"] == "2026-07-15T09:00:00+00:00"
    assert pricebook.find_by_url("https://www.ikea.com/eg/en/p/other-product/") is None


def test_curated_rows_get_live_price(snapshot_dir, monkeypatch):
    monkeypatch.setattr("services.sourcing.load_sources", lambda: {
        "sofa.white_linen": [
            {"title": "SÖDERHAMN 3-seat sofa", "retailer": "IKEA Egypt",
             "url": "https://www.ikea.com/eg/en/p/soederhamn-3-seat-sofa-s79030571/",
             "price": "~EGP 38,900"},
            {"title": "Oatmeal linen sofa", "retailer": "Homzmart",
             "url": "https://homzmart.com/en/search?q=linen%20sofa", "price": "~EGP 32,000"},
        ]
    })
    rows = curated_matches("sofa.white_linen")
    assert rows[0]["price"] == "EGP 41,500"  # estimate replaced by scraped price
    assert rows[0]["image"] == "https://www.ikea.com/eg/en/images/products/soederhamn.jpg"
    assert rows[1]["price"] == "~EGP 32,000"  # no snapshot match -> estimate kept


def test_format_egp():
    assert pricebook.format_egp(41500.0) == "EGP 41,500"
    assert pricebook.format_egp(485.0) == "EGP 485"


def test_catalog_rows_carry_dominant_color(snapshot_dir, monkeypatch):
    # The offline colour map is keyed by product-photo URL; the catalog joins it onto each row
    # (B.3 render steering). A row with no colour entry simply reports color=None.
    monkeypatch.setattr(pricebook, "_colors_cache", {
        "https://www.ikea.com/eg/en/images/products/soederhamn.jpg": "#8a5a3c",
    })
    row = pricebook.catalog()["rows"][0]
    assert row["color"] == "#8a5a3c"
    # Unknown image → None, never a crash.
    monkeypatch.setattr(pricebook, "_colors_cache", {})
    assert pricebook.catalog()["rows"][0]["color"] is None
