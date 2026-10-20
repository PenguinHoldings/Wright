"""Share links — owner-authed create, PUBLIC read by token, and the privacy boundary
(the public payload must never carry owner/project/token/internal fields)."""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy import select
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
    test_client = TestClient(app)
    # Keep the isolated session factory available to tests that need to advance a link's
    # materialized expiry without touching the repository's real development database.
    test_client._wright_test_session = TestSession
    yield test_client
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
    assert datetime.fromisoformat(r.json()["expires_at"].replace("Z", "+00:00")) > datetime.now(timezone.utc)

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


def test_expired_token_is_404_and_has_same_response_as_unknown(client):
    token = client.post("/api/share", json={"image_url": "x"}, headers=ALICE).json()["token"]
    with client._wright_test_session() as db:
        link = db.scalar(select(models.ShareLink).where(models.ShareLink.token == token))
        link.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()

    expired = client.get(f"/api/share/{token}")
    unknown = client.get("/api/share/unknown-expired-shaped-token")
    assert expired.status_code == unknown.status_code == 404
    assert expired.json() == unknown.json()


def test_tokens_are_unique_and_unguessable_shaped(client, monkeypatch):
    import config

    monkeypatch.setitem(config.QUOTA_PER_DAY, "share", 100)
    monkeypatch.setattr(config, "RATE_PER_MIN", 0)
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


def test_cannot_create_share_for_another_account_project(client):
    project = client.post(
        "/api/projects", json={"name": "Alice private home", "scene": {"secret": True}}, headers=ALICE
    ).json()
    denied = client.post(
        "/api/share",
        json={"image_url": "https://cdn.example/bob-must-not-see.jpg", "project_id": project["id"]},
        headers=BOB,
    )
    assert denied.status_code == 404
    assert denied.json() == {"detail": "project not found"}
    assert client.get(f"/api/share/{project['id']}").status_code == 404


def test_share_open_does_not_record_bearer_token(client):
    token = client.post("/api/share", json={"image_url": "x"}, headers=ALICE).json()["token"]
    assert client.get(f"/api/share/{token}").status_code == 200
    with client._wright_test_session() as db:
        event = db.scalar(
            select(models.AnalyticsEvent).where(models.AnalyticsEvent.name == "share_opened")
        )
        assert event is not None
        assert token not in event.session_id
        assert token not in str(event.props)


def test_a_shared_design_travels_with_its_picture_and_a_guest_can_share(client):
    design = {"version": 1, "plan": "compound-3br-165", "look": "sand-linen", "grade": "super_lux", "designer": True, "rooms": {}}
    r = client.post("/api/share", json={"image_url": "https://cdn/room.webp", "title": "My reception", "design": design}, headers=ALICE)
    assert r.status_code == 201
    pub = client.get(f"/api/share/{r.json()['token']}").json()
    assert pub["design"] == design and pub["image_url"] == "https://cdn/room.webp"
    # Links are posted where they stay up: they last about a year, not a week.
    expires = datetime.fromisoformat(r.json()["expires_at"].replace("Z", "+00:00"))
    assert expires > datetime.now(timezone.utc) + timedelta(days=300)
    too_big = {"blob": "x" * 250_000}
    assert client.post("/api/share", json={"image_url": "https://cdn/r.jpg", "design": too_big}, headers=ALICE).status_code == 413


def test_shares_are_limited_per_visitor(client, monkeypatch):
    import config

    monkeypatch.setitem(config.QUOTA_PER_DAY, "share", 2)
    monkeypatch.setattr(config, "RATE_PER_MIN", 0)
    codes = [client.post("/api/share", json={"image_url": "https://cdn/r.jpg"}, headers=BOB).status_code for _ in range(3)]
    assert codes == [201, 201, 429]


def test_in_production_a_share_picture_must_be_ours(client, monkeypatch):
    import config
    from routes.share import _hosted_by_us

    monkeypatch.setattr(config, "APP_ENV", "production")
    monkeypatch.setenv("R2_PUBLIC_BASE_URL", "https://cdn.wright.app")
    assert _hosted_by_us("https://cdn.wright.app/user-content/abc.webp")
    assert _hosted_by_us("https://v3.fal.media/files/x.webp")
    assert not _hosted_by_us("https://cdn.wright.app.evil.com/x.webp")
    assert not _hosted_by_us("https://example.com/anything.jpg")
    assert not _hosted_by_us("javascript:alert(1)")
