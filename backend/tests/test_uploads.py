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


def test_only_real_photos_are_accepted(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "LOCAL_UPLOADS", tmp_path)
    client = TestClient(app)
    svg = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    assert client.post("/api/refs/upload", files={"file": ("x.svg", svg, "image/svg+xml")}).status_code == 415
    # Labelled a PNG, but not one.
    assert client.post("/api/refs/upload", files={"file": ("x.png", svg, "image/png")}).status_code == 415
    webp = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"0" * 32
    assert client.post("/api/refs/upload", files={"file": ("x.webp", webp, "image/webp")}).status_code == 200
