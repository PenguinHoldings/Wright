"""Production auth — JWT integration coverage without any real provider.

Uses a locally generated RSA keypair and a stub JWKS client, so no Supabase project,
secret, or network access is needed. Exercises the real `_verify_token` decode path
(audience, expiry, signature) plus the `APP_ENV=production` branch of
`get_current_user` through `GET /api/projects`.

Runs against an isolated in-memory SQLite via a get_session override. Never weakens
production: X-Dev-User alone must still 401.
"""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import auth
import models  # noqa: F401 — register mapped classes
from app import app
from db import Base, get_session


def _keypair():
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa

    private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private_pem = private.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()
    public_pem = private.public_key().public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode()
    return private_pem, public_pem


PRIVATE_PEM, PUBLIC_PEM = _keypair()

OTHER_PRIVATE_PEM, _ = _keypair()


class _StubKey:
    def __init__(self, key):
        self.key = key


class _StubJwksClient:
    def get_signing_key_from_jwt(self, token):
        return _StubKey(PUBLIC_PEM)


def _token(private_pem=PRIVATE_PEM, audience="authenticated", lifetime=timedelta(hours=1), email="prod@wright.local"):
    import jwt

    now = datetime.now(timezone.utc)
    payload = {
        "sub": "supabase-uid-1",
        "email": email,
        "aud": audience,
        "iat": now,
        "exp": now + lifetime,
        "user_metadata": {"full_name": "Prod User"},
    }
    return jwt.encode(payload, private_pem, algorithm="RS256")


@pytest.fixture()
def prod_client(monkeypatch):
    monkeypatch.setattr(auth, "APP_ENV", "production")
    monkeypatch.setattr(auth, "_jwks_client", _StubJwksClient)
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def _override():
        s = TestSession()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_session] = _override
    # Yield both the client and a session factory so tests can inspect rows directly.
    yield TestClient(app), TestSession
    app.dependency_overrides.clear()


def _bearer(token):
    return {"Authorization": f"Bearer {token}"}


def test_missing_token_is_401(prod_client):
    client, _ = prod_client
    r = client.get("/api/projects")
    assert r.status_code == 401


def test_dev_header_alone_is_401_in_production(prod_client):
    client, _ = prod_client
    # Production must never accept X-Dev-User as auth.
    r = client.get("/api/projects", headers={"X-Dev-User": "alice@wright.local"})
    assert r.status_code == 401


def test_malformed_token_is_401(prod_client):
    client, _ = prod_client
    r = client.get("/api/projects", headers=_bearer("not-a-jwt"))
    assert r.status_code == 401


def test_wrong_audience_is_401(prod_client):
    client, _ = prod_client
    r = client.get("/api/projects", headers=_bearer(_token(audience="someone-else")))
    assert r.status_code == 401


def test_expired_token_is_401(prod_client):
    client, _ = prod_client
    r = client.get(
        "/api/projects", headers=_bearer(_token(lifetime=timedelta(hours=-1)))
    )
    assert r.status_code == 401


def test_wrong_signing_key_is_401(prod_client):
    client, _ = prod_client
    r = client.get(
        "/api/projects", headers=_bearer(_token(private_pem=OTHER_PRIVATE_PEM))
    )
    assert r.status_code == 401


def test_token_without_email_is_401(prod_client):
    client, _ = prod_client
    r = client.get("/api/projects", headers=_bearer(_token(email=None)))
    assert r.status_code == 401


def test_valid_token_authenticates_and_reuses_user(prod_client):
    client, TestSession = prod_client
    headers = _bearer(_token())
    r = client.get("/api/projects", headers=headers)
    assert r.status_code == 200
    assert r.json() == []

    r = client.post("/api/projects", json={"name": "Staging home", "scene": {}}, headers=headers)
    assert r.status_code == 201

    # Same token twice: exactly one user row, bound to the supabase subject.
    s = TestSession()
    try:
        users = s.scalars(select(models.User)).all()
        assert [u.email for u in users] == ["prod@wright.local"]
        assert users[0].auth_provider == "supabase"
        assert users[0].auth_subject == "supabase-uid-1"
    finally:
        s.close()


# --- Guests: Wright is free and asks for sign-in only at save ---------------------------

GUEST = "3f0c1a52-7a3e-4c55-9d7e-1b2a3c4d5e6f"


def _designer(client, headers):
    return client.post("/api/designer", json={"messages": [{"role": "user", "content": "hi"}]}, headers=headers)


def test_guest_can_use_the_designer(prod_client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    client, Session = prod_client
    r = _designer(client, {"X-Wright-Anon": GUEST})
    assert r.status_code == 200
    with Session() as s:
        guest = s.scalar(select(models.User).where(models.User.email == f"{GUEST}@{auth.ANON_DOMAIN}"))
        assert guest is not None and guest.auth_provider == "anonymous"


def test_designer_without_session_id_is_401(prod_client):
    client, _ = prod_client
    assert _designer(client, {}).status_code == 401
    assert _designer(client, {"X-Wright-Anon": "not-a-uuid"}).status_code == 401


def test_bad_token_is_not_downgraded_to_guest(prod_client):
    client, _ = prod_client
    r = _designer(client, {"X-Wright-Anon": GUEST, **_bearer("not-a-jwt")})
    assert r.status_code == 401


def test_guest_cannot_list_projects(prod_client):
    client, _ = prod_client
    assert client.get("/api/projects", headers={"X-Wright-Anon": GUEST}).status_code == 401
