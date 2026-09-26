"""The model proxy serves only catalog-known IKEA ids, validates bytes, and caches."""
import httpx
import pytest
from fastapi.testclient import TestClient

import routes.models as models
from app import app


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(models, "CACHE", tmp_path)
    monkeypatch.setattr(models, "_known", lambda: {"30618519": "https://ikea.example/30618519-mini.glb"})
    return TestClient(app)


def test_unknown_or_malformed_ids_404(client):
    assert client.get("/api/models/ikea/12345678.glb").status_code == 404
    assert client.get("/api/models/ikea/..%2Fsecret.glb").status_code == 404


def test_fetches_once_then_serves_from_cache(client, monkeypatch, tmp_path):
    calls = []

    def fake_get(url, **kw):
        calls.append(url)
        return httpx.Response(200, content=b"glTF\x02\x00\x00\x00rest", request=httpx.Request("GET", url))

    monkeypatch.setattr(models.httpx, "get", fake_get)
    for _ in range(2):
        r = client.get("/api/models/ikea/30618519.glb")
        assert r.status_code == 200 and r.content.startswith(b"glTF")
        assert r.headers["content-type"] == "model/gltf-binary" and "immutable" in r.headers["cache-control"]
    assert len(calls) == 1 and (tmp_path / "30618519.glb").exists()


def test_rejects_non_glb_bytes(client, monkeypatch):
    monkeypatch.setattr(models.httpx, "get", lambda url, **kw: httpx.Response(200, content=b"<html>", request=httpx.Request("GET", url)))
    assert client.get("/api/models/ikea/30618519.glb").status_code == 502
