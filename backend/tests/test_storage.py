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
        self.deletes = []
        self.signed = []

    def put_object(self, **kw):
        self.calls.append(kw)

    def delete_object(self, **kw):
        self.deletes.append(kw)

    def generate_presigned_url(self, operation, *, Params, ExpiresIn):
        self.signed.append({"operation": operation, "Params": Params, "ExpiresIn": ExpiresIn})
        return f"https://signed.example/{Params['Key']}?expires={ExpiresIn}"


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


def test_store_bytes_content_addressed(monkeypatch):
    for k, v in R2_ENV.items():
        monkeypatch.setenv(k, v)
    fake = _FakeClient()
    monkeypatch.setattr(storage, "_client", lambda cfg: fake)
    data = b"\xff\xd8user-photo-bytes"
    url = storage.store_bytes(data, "image/jpeg", "user-content")
    sha = hashlib.sha256(data).hexdigest()
    assert url == f"https://pub-x.r2.dev/user-content/{sha}.jpg"
    assert fake.calls[0]["Key"] == f"user-content/{sha}.jpg"


def test_store_bytes_none_when_unconfigured(monkeypatch):
    _unset_r2(monkeypatch)
    assert storage.store_bytes(b"x", "image/png", "user-content") is None


def test_delete_stored_only_our_urls(monkeypatch):
    for k, v in R2_ENV.items():
        monkeypatch.setenv(k, v)
    fake = _FakeClient()
    monkeypatch.setattr(storage, "_client", lambda cfg: fake)
    # Ours → deleted.
    assert storage.delete_stored("https://pub-x.r2.dev/user-content/abc.jpg") is True
    assert fake.deletes[0]["Key"] == "user-content/abc.jpg"
    # Someone else's URL → refused, no delete issued.
    assert storage.delete_stored("https://evil.example/abc.jpg") is False
    assert len(fake.deletes) == 1
    # Catalog assets are public/immutable and never a customer deletion target.
    assert storage.delete_stored("https://pub-x.r2.dev/assets/chair.glb") is False
    assert len(fake.deletes) == 1


def test_private_objects_use_random_private_keys_and_bounded_signed_urls(monkeypatch):
    for k, v in R2_ENV.items():
        monkeypatch.setenv(k, v)
    fake = _FakeClient()
    monkeypatch.setattr(storage, "_client", lambda cfg: fake)

    first = storage.store_private_bytes(b"same bytes", "image/png", "references", expires_in=7200)
    second = storage.store_private_bytes(b"same bytes", "image/png", "references", expires_in=7200)

    assert first is not None and second is not None
    assert first["key"].startswith("private/references/")
    assert first["key"].endswith(".png")
    assert first["key"] != second["key"]  # identical customer uploads do not share deletion fate
    assert first["sha256"] == second["sha256"]
    assert first["url"].endswith("?expires=3600")  # upper bound, not caller-controlled
    assert all(call["Key"].startswith("private/references/") for call in fake.calls)
    assert all(call["CacheControl"] == "private, no-store" for call in fake.calls)


def test_private_url_and_delete_reject_public_paths(monkeypatch):
    for k, v in R2_ENV.items():
        monkeypatch.setenv(k, v)
    fake = _FakeClient()
    monkeypatch.setattr(storage, "_client", lambda cfg: fake)

    assert storage.signed_private_url("assets/chair.glb") is None
    assert storage.signed_private_url("private/../assets/chair.glb") is None
    assert storage.delete_private_key("assets/chair.glb") is False
    assert storage.delete_private_key("private/../other.jpg") is False
    assert fake.signed == []
    assert fake.deletes == []


def test_private_store_rejects_catalog_or_traversal_prefix(monkeypatch):
    for k, v in R2_ENV.items():
        monkeypatch.setenv(k, v)
    fake = _FakeClient()
    monkeypatch.setattr(storage, "_client", lambda cfg: fake)

    with pytest.raises(ValueError):
        storage.store_private_bytes(b"x", "image/png", "../assets")
    with pytest.raises(ValueError):
        storage.store_private_bytes(b"x", "image/png", "textures")
    assert fake.calls == []


def test_private_delete_only_deletes_explicit_private_key(monkeypatch):
    for k, v in R2_ENV.items():
        monkeypatch.setenv(k, v)
    fake = _FakeClient()
    monkeypatch.setattr(storage, "_client", lambda cfg: fake)

    assert storage.delete_private_key("private/references/object.png") is True
    assert fake.deletes == [{"Bucket": "wright-assets", "Key": "private/references/object.png"}]
