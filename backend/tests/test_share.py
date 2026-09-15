"""Share links — owner-authed create, PUBLIC read by token, and the privacy boundary
(the public payload must never carry owner/project/token/internal fields)."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import models  # noqa: F401
from app import app
from db import Base, get_session

ALICE = {"X-Dev-User": "alice@wright.local"}
BOB = {"X-Dev-User": "bob@wright.local"}


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, expire_on_commit=False)

    def _override():
        s = TestSession()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_session] = _override
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_public_read_exposes_only_safe_fields(client):
    r = client.post(
        "/api/share",
        json={"image_url": "https://cdn/r.jpg", "title": "Sunny living room", "subtitle": "japandi"},
        headers=ALICE,
    )
    assert r.status_code == 201
    token = r.json()["token"]
    assert r.json()["path"] == f"/s/{token}"

    pub = client.get(f"/api/share/{token}")  # no auth header — public
    assert pub.status_code == 200
    body = pub.json()
    assert body["image_url"] == "https://cdn/r.jpg"
    assert body["title"] == "Sunny living room"
    assert body["subtitle"] == "japandi"
    for private in ("user_id", "project_id", "token", "id", "revoked"):
        assert private not in body  # privacy boundary


def test_revoke_is_owner_only(client):
    token = client.post("/api/share", json={"image_url": "x"}, headers=ALICE).json()["token"]
    assert client.delete(f"/api/share/{token}", headers=BOB).status_code == 404  # not Bob's
    assert client.get(f"/api/share/{token}").status_code == 200
    assert client.delete(f"/api/share/{token}", headers=ALICE).status_code == 204
    assert client.get(f"/api/share/{token}").status_code == 404  # revoked → gone


def test_unknown_token_is_404(client):
    assert client.get("/api/share/does-not-exist").status_code == 404


def test_tokens_are_unique_and_unguessable_shaped(client):
    tokens = {
        client.post("/api/share", json={"image_url": "x"}, headers=ALICE).json()["token"]
        for _ in range(50)
    }
    assert len(tokens) == 50  # no collisions, not sequential
    for token in tokens:
        assert len(token) >= 16


def test_revoked_and_unknown_tokens_are_indistinguishable(client):
    token = client.post("/api/share", json={"image_url": "x"}, headers=ALICE).json()["token"]
    assert client.delete(f"/api/share/{token}", headers=ALICE).status_code == 204
    revoked = client.get(f"/api/share/{token}")
    unknown = client.get("/api/share/does-not-exist-at-all")
    assert revoked.status_code == unknown.status_code == 404
    assert revoked.json() == unknown.json()  # same shape: no oracle for guessing tokens


def test_public_read_never_leaks_owner_even_with_project(client):
    pid = client.post("/api/projects", json={"name": "P", "scene": {}}, headers=ALICE).json()["id"]
    token = client.post(
        "/api/share", json={"image_url": "x", "project_id": pid}, headers=ALICE
    ).json()["token"]
    body = client.get(f"/api/share/{token}").json()
    assert "project_id" not in body
    assert "user_id" not in body
