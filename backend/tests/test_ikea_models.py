"""IKEA rotera payloads → true footprint and height in metres."""
from sourcing.ikea_models import parse_model


def m(**kw):
    return {"modelUrl": "https://web-api.ikea.com/eg/en/rotera/static/models/1-mini.glb",
            "measurements": [{"measurementType": k.replace("_", " "), "value": v} for k, v in kw.items()]}


def test_sofa_width_depth_height():
    r = parse_model(m(width=1870, depth=790, height=770, seat_height=430))
    assert r["dims"] == {"w": 1.87, "d": 0.79, "h": 0.77} and r["model_url"].endswith("1-mini.glb")


def test_rug_long_side_is_width():
    assert parse_model(m(length=2400, width=1700, thickness=12), "rug")["dims"] == {"w": 2.4, "d": 1.7, "h": 0.012}


def test_bed_width_across_headboard():
    assert parse_model(m(length=2060, width=1760, height=1000), "bed frame")["dims"] == {"w": 1.76, "d": 2.06, "h": 1.0}


def test_round_items_use_diameter():
    assert parse_model(m(diameter=450, height=300))["dims"] == {"w": 0.45, "d": 0.45, "h": 0.3}


def test_missing_model_or_garbage():
    assert parse_model({"measurements": []})["model_url"] is None
    assert parse_model("nope") is None
