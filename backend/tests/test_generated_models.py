"""Generated models: one untextured mesh per product, served in the colour and material its id names."""
import json

import pytest
from fastapi.testclient import TestClient

import routes.models as models
from app import app


def glb(gltf: dict, blob: bytes = b"\x00" * 8) -> bytes:
    return models.pack_glb({**gltf, "buffers": [{"uri": "m.bin", "byteLength": len(blob)}]}, {"m.bin": blob})


def parse(data: bytes) -> dict:
    return json.loads(data[20:20 + int.from_bytes(data[12:16], "little")])


SRC = {"asset": {"version": "2.0"}, "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": 8}],
       "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "COLOR_0": 1}}]}]}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(models, "GENERATED", tmp_path / "generated")
    monkeypatch.setattr(models, "GENERATED_CACHE", tmp_path / "cache")
    (tmp_path / "generated").mkdir()
    (tmp_path / "generated" / "gen_ariika_123.glb").write_bytes(glb(SRC))
    return TestClient(app)


def test_tint_gives_every_primitive_one_material_in_linear_colour():
    out = parse(models.tint_glb(glb(SRC), "ffffff", 0.55, 0.0))
    assert out["materials"][0]["pbrMetallicRoughness"] == {"baseColorFactor": [1.0, 1.0, 1.0, 1], "roughnessFactor": 0.55, "metallicFactor": 0.0}
    assert out["meshes"][0]["primitives"][0] == {"attributes": {"POSITION": 0}, "material": 0}
    # sRGB mid grey is about 0.216 linear: the renderer expects linear factors.
    assert parse(models.tint_glb(glb(SRC), "808080", 0.5, 0))["materials"][0]["pbrMetallicRoughness"]["baseColorFactor"][0] == pytest.approx(0.2159, abs=1e-3)


def test_a_painted_model_keeps_its_other_parts():
    src = {**SRC, "materials": [{"name": "part0", "pbrMetallicRoughness": {"baseColorFactor": [0.7, 0.7, 0.6, 1]}},
                               {"name": "part1", "pbrMetallicRoughness": {"baseColorFactor": [0.02, 0.02, 0.02, 1]}}],
           "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "material": 0}]}, {"primitives": [{"attributes": {"POSITION": 0}, "material": 1}]}]}
    out = parse(models.tint_glb(glb(src), "ffffff", 0.95, 0.0))
    assert out["materials"][0]["pbrMetallicRoughness"]["baseColorFactor"] == [1.0, 1.0, 1.0, 1]
    assert out["materials"][1]["pbrMetallicRoughness"]["baseColorFactor"] == [0.02, 0.02, 0.02, 1]
    assert [m["primitives"][0]["material"] for m in out["meshes"]] == [0, 1]

def test_serves_the_base_mesh_and_a_tinted_variant(client):
    assert client.get("/api/models/library/gen_ariika_123.glb").status_code == 200
    r = client.get("/api/models/library/gen_ariika_123_c8b89cw.glb")
    assert r.status_code == 200 and r.content[:4] == b"glTF"
    assert parse(r.content)["materials"][0]["pbrMetallicRoughness"]["roughnessFactor"] == 0.55
    metal = parse(client.get("/api/models/library/gen_ariika_123_2e2a25m.glb").content)
    assert metal["materials"][0]["pbrMetallicRoughness"]["metallicFactor"] == 1.0


def test_unknown_products_and_bad_variants_404(client):
    assert client.get("/api/models/library/gen_ariika_999_c8b89cw.glb").status_code == 404
    assert client.get("/api/models/library/gen_ariika_123_c8b89cz.glb").status_code == 404
