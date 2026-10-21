"""Adapter parse functions against captured-shape fixtures — the offline safety net.
A retailer changing its payload shape shows up here as a parse returning [] / None,
which the refresh CLI treats as 'keep the previous snapshot'."""
import json
from pathlib import Path

from sourcing.adapters import ikea, jsonld, shopify, woocommerce
from sourcing.schema import parse_price

FIXTURES = Path(__file__).parent / "fixtures"


def load(name: str):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def test_parse_price_handles_retailer_formats():
    assert parse_price("24999.00") == 24999.0
    assert parse_price("38,900") == 38900.0
    assert parse_price("EGP 1,250.50") == 1250.5
    assert parse_price("1.234,56") == 1234.56
    assert parse_price(64900) == 64900.0
    assert parse_price(None) is None
    assert parse_price("call for price") is None


def test_shopify_parse():
    rows = shopify.parse_products(load("shopify_products.json"), {"id": "ariika", "base_url": "https://ariika.com", "category": "furniture"})
    assert len(rows) == 3  # gift card without variants is dropped
    sofa = rows[0]
    assert sofa.retailer == "ariika"
    assert sofa.url == "https://ariika.com/products/capri-3-seater-sofa"
    assert sofa.price_egp == 24999.0  # the AVAILABLE variant, not the cheaper sold-out one
    assert sofa.compare_at_egp == 29999.0
    assert sofa.availability == "in_stock"
    assert sofa.image == "https://cdn.shopify.com/s/files/capri.jpg"
    bean_bag = rows[1]
    assert bean_bag.availability == "out_of_stock"
    assert bean_bag.image is None
    assert bean_bag.variants is None  # one version: nothing to choose between


def test_shopify_sized_product_is_never_priced_by_its_smallest_size():
    rows = shopify.parse_products(load("shopify_products.json"), {"id": "ariika", "base_url": "https://ariika.com", "category": "furniture"})
    rug = next(r for r in rows if r.title == "Bayaka Wool Rug")
    # The dearest size in stock (the sold-out 250x350 doesn't count), not the 90x60 sample.
    assert rug.price_egp == 6366.0
    sizes = {v["label"]: (v["size"], v["price_egp"], v["available"]) for v in rug.variants}
    assert sizes["90  x 60 cm"] == ([0.9, 0.6], 606.0, True)
    assert sizes["200 x 300 cm"] == ([3.0, 2.0], 6366.0, True)
    assert sizes["250 x 350 cm"][2] is False


def test_parse_size_reads_variant_labels():
    from sourcing.schema import parse_size

    assert parse_size("150  x 200 cm") == (2.0, 1.5)
    assert parse_size("160×230") == (2.3, 1.6)
    assert parse_size("Beige") is None
    assert parse_size(None) is None


def test_woocommerce_parse():
    rows = woocommerce.parse_products(load("woocommerce_products.json"), {"id": "cleopatra_store", "category": "tile", "unit": "m2", "brand": "Ceramica Cleopatra"})
    assert len(rows) == 3
    amazon = rows[0]
    assert amazon.price_egp == 485.0  # minor units divided out
    assert amazon.compare_at_egp == 520.0
    assert amazon.unit == "m2"
    assert amazon.raw_category == "Porcelain Floor Tiles"
    luna = rows[1]
    assert luna.title == "Luna White 25×75 Wall"  # entities + tags stripped
    assert luna.compare_at_egp is None  # regular == sale -> not on sale
    assert luna.availability == "out_of_stock"


def test_woocommerce_by_category():
    from sourcing.adapters import woocommerce

    calls = []

    class Http:
        def get_json(self, url):
            calls.append(url)
            cat = url.split("category=")[1].split("&")[0]
            return [{"id": 1 if cat == "10" else 2, "name": "Door &amp; frame", "permalink": f"https://s.example/p/{cat}",
                     "prices": {"price": "1250000", "currency_minor_unit": 2}}]

    config = {"id": "shop", "base_url": "https://s.example/en", "categories": {"10": "doors", "20": "paint"}}
    rows = list(woocommerce.fetch(config, Http()))
    assert [r.category for r in rows] == ["doors", "paint"]
    assert rows[0].price_egp == 12500.0 and rows[0].title == "Door & frame"
    assert calls[0].startswith("https://s.example/en/wp-json/wc/store/v1/products?per_page=100&category=10&page=1")


def test_ikea_parse():
    rows = ikea.parse_search(load("ikea_search.json"), {"id": "ikea_eg", "category": "furniture"}, query="sofa")
    assert len(rows) == 2  # row without url/itemNo dropped
    soderhamn = rows[0]
    assert soderhamn.retailer_sku == "79030571"
    assert soderhamn.title == "SÖDERHAMN 3-seat sofa Fridtuna light beige"
    assert soderhamn.price_egp == 38900.0
    assert soderhamn.compare_at_egp == 42900.0
    assert soderhamn.brand == "IKEA"
    landskrona = rows[1]
    assert landskrona.price_egp == 64900.0
    assert landskrona.compare_at_egp is None


def test_jsonld_parse_product_page():
    html = (FIXTURES / "prestashop_product.html").read_text(encoding="utf-8")
    row = jsonld.parse_product_page(html, "https://www.mazloumhome.com/porcelain/197-palermo-beige.html", {"id": "mazloum", "category": "tile", "unit": "m2"})
    assert row is not None
    assert row.retailer_sku == "PAL-6012-BG"
    assert row.title == "Palermo Beige Porcelain 60x120"
    assert row.price_egp == 1250.0
    assert row.brand == "Mazloum"
    assert row.availability == "in_stock"
    assert row.image == "https://www.mazloumhome.com/img/p/palermo-beige.jpg"


def test_jsonld_ignores_pages_without_product():
    assert jsonld.parse_product_page("<html><body>a category page</body></html>", "https://x.com/cat", {"id": "x"}) is None


def test_jsonld_sitemap():
    urls = jsonld.parse_sitemap((FIXTURES / "sitemap.xml").read_text(encoding="utf-8"))
    assert len(urls) == 4
    assert urls[0].endswith("197-palermo-beige.html")


def test_woocommerce_variable_product_takes_the_dearest_version_and_unknown_stock():
    rows = woocommerce.parse_products(load("woocommerce_products.json"), {"id": "cleopatra_store", "category": "tile", "unit": "m2", "brand": "Ceramica Cleopatra"})
    opal = next(r for r in rows if r.title == "Opal Beige")
    assert opal.price_egp == 743.0  # First Choice, not the 490 the parent reports nor the 594 Second Choice
    assert opal.availability is None  # the parent's "out of stock" flag is not the truth for its versions
