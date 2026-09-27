"""The library route packs a whitelisted Poly Haven glTF into one GLB, once, and serves it."""
import json

import httpx
import pytest
from fastapi.testclient import TestClient

import routes.models as models
from app import app

BASE = "https://dl.polyhaven.org/file/ph-assets/Models/"
GLTF = {
    "asset": {"version": "2.0"},
    "buffers": [{"uri": "m.bin", "byteLength": 6}],
    "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": 6}],
    "images": [{"uri": "textures/d.jpg"}],
}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(models, "LIBRARY_CACHE", tmp_path)
    monkeypatch.setattr(models, "LIBRARY_BAKED", tmp_path / "baked")
    monkeypatch.setattr(models, "_library", lambda: {"vase_01": {"gltf": BASE + "v.gltf", "files": {"m.bin": BASE + "m.bin", "textures/d.jpg": BASE + "d.jpg"}}})
    return TestClient(app)


def fake_get(calls):
    def get(url, **kw):
        calls.append(url)
        body = json.dumps(GLTF).encode() if url.endswith(".gltf") else b"\x01\x02\x03\x04\x05\x06" if url.endswith(".bin") else b"\xff\xd8jpeg"
        return httpx.Response(200, content=body, request=httpx.Request("GET", url))
    return get


def test_unknown_ids_404(client):
    assert client.get("/api/models/library/nope.glb").status_code == 404
    assert client.get("/api/models/library/..%2Fx.glb").status_code == 404


def test_packs_once_into_a_valid_glb(client, monkeypatch, tmp_path):
    calls = []
    monkeypatch.setattr(models.httpx, "get", fake_get(calls))
    for _ in range(2):
        r = client.get("/api/models/library/vase_01.glb")
        assert r.status_code == 200 and r.content[:4] == b"glTF"
    assert len(calls) == 3 and (tmp_path / "vase_01.glb").exists()
    data = r.content
    assert int.from_bytes(data[8:12], "little") == len(data)
    jlen = int.from_bytes(data[12:16], "little")
    doc = json.loads(data[20:20 + jlen])
    assert "uri" not in doc["buffers"][0] and doc["images"][0]["mimeType"] == "image/jpeg"
    assert doc["images"][0]["bufferView"] == 1 and doc["bufferViews"][1]["byteOffset"] == 8


def test_refuses_non_polyhaven_urls(client, monkeypatch):
    monkeypatch.setattr(models, "_library", lambda: {"evil": {"gltf": "https://evil.example/x.gltf", "files": {}}})
    assert client.get("/api/models/library/evil.glb").status_code == 404


def test_serves_the_baked_model_without_fetching(client, monkeypatch, tmp_path):
    (tmp_path / "baked").mkdir()
    (tmp_path / "baked" / "vase_01.glb").write_bytes(b"glTFbaked")
    monkeypatch.setattr(models.httpx, "get", lambda *a, **k: (_ for _ in ()).throw(AssertionError("no fetch")))
    r = client.get("/api/models/library/vase_01.glb")
    assert r.status_code == 200 and r.content == b"glTFbaked"
