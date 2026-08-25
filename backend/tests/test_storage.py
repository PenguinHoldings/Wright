"""R2 storage seam — pass-through when unconfigured, content-hashed upload when configured,
and a best-effort fallback that never loses a render."""
import hashlib

import pytest

import storage

R2_ENV = {
    "R2_BUCKET": "wright-assets",
    "R2_ENDPOINT": "https://acct.r2.cloudflarestorage.com",
    "R2_ACCESS_KEY_ID": "id",
    "R2_SECRET_ACCESS_KEY": "secret",
    "R2_PUBLIC_BASE_URL": "https://pub-x.r2.dev/",
}


class _Resp:
    def __init__(self, data: bytes, content_type: str):
        self.content = data
        self.headers = {"content-type": content_type}

    def raise_for_status(self):
        pass


class _FakeClient:
    def __init__(self):
        self.calls = []

    def put_object(self, **kw):
        self.calls.append(kw)


def _unset_r2(monkeypatch):
    for k in R2_ENV:
        monkeypatch.delenv(k, raising=False)


def test_passthrough_when_unconfigured(monkeypatch):
    _unset_r2(monkeypatch)
    assert storage.persist_external_url("https://fal/r.jpg", "renders") == "https://fal/r.jpg"


def test_uploads_and_returns_durable_url(monkeypatch):
    for k, v in R2_ENV.items():
        monkeypatch.setenv(k, v)
    data = b"\xff\xd8fake-jpeg-bytes"
    monkeypatch.setattr(storage.httpx, "get", lambda *a, **k: _Resp(data, "image/jpeg"))
    fake = _FakeClient()
    monkeypatch.setattr(storage, "_client", lambda cfg: fake)

    url = storage.persist_external_url("https://fal/render.jpg?token=abc", "renders")

    sha = hashlib.sha256(data).hexdigest()
    assert len(fake.calls) == 1
    key = fake.calls[0]["Key"]
    assert key.startswith(f"renders/{sha}")
    assert fake.calls[0]["Bucket"] == "wright-assets"
    assert fake.calls[0]["ContentType"] == "image/jpeg"
    assert url == f"https://pub-x.r2.dev/{key}"  # public base, trailing slash normalized


def test_falls_back_to_source_on_error(monkeypatch):
    for k, v in R2_ENV.items():
        monkeypatch.setenv(k, v)

    def _boom(*a, **k):
        raise RuntimeError("network down")

    monkeypatch.setattr(storage.httpx, "get", _boom)
    assert storage.persist_external_url("https://fal/r.jpg", "renders") == "https://fal/r.jpg"
