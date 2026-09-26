"""Local development upload store: refs upload lands on disk and is served back."""
from fastapi.testclient import TestClient

import storage
from app import app


def test_upload_is_stored_locally_and_served(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "LOCAL_UPLOADS", tmp_path)
    monkeypatch.setattr("routes.uploads.LOCAL_UPLOADS", tmp_path)
    for k in ("R2_BUCKET", "FAL_KEY"):
        monkeypatch.delenv(k, raising=False)
    client = TestClient(app)
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 64
    r = client.post("/api/refs/upload", files={"file": ("cap.png", png, "image/png")})
    assert r.status_code == 200
    url = r.json()["url"]
    assert url.startswith("/api/uploads/user-content/")
    got = client.get(url)
    assert got.status_code == 200 and got.content == png


def test_uploads_route_refuses_path_escape(tmp_path, monkeypatch):
    monkeypatch.setattr("routes.uploads.LOCAL_UPLOADS", tmp_path)
    client = TestClient(app)
    assert client.get("/api/uploads/../../etc/passwd").status_code == 404
