"""Account erasure — app-owned records are removed and the completion is auditable."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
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
    TestSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def _override():
        session = TestSession()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_session] = _override
    test_client = TestClient(app)
    test_client._wright_test_session = TestSession
    yield test_client
    app.dependency_overrides.clear()


def test_account_deletion_removes_owned_rows_and_anonymizes_audit(client):
    project = client.post(
        "/api/projects", json={"name": "Private home", "scene": {"v": 1}}, headers=ALICE
    ).json()
    client.put(
        f"/api/projects/{project['id']}", json={"scene": {"v": 2}}, headers=ALICE
    )
    share = client.post(
        "/api/share",
        json={"image_url": "https://cdn.example/private.jpg", "project_id": project["id"]},
        headers=ALICE,
    ).json()
    client.post(
        "/api/events", json={"session_id": "alice-session", "events": [{"name": "home_viewed"}]}, headers=ALICE
    )

    result = client.delete("/api/account", headers=ALICE)
    assert result.status_code == 200
    body = result.json()
    assert body["deleted"] is True
    assert body["projects_deleted"] == 1
    assert body["scene_versions_deleted"] == 1
    assert body["share_links_deleted"] == 1
    assert body["analytics_anonymized"] == 2  # prior event + account_deleted audit

    with client._wright_test_session() as db:
        assert db.scalar(select(models.User).where(models.User.email == "alice@wright.local")) is None
        assert db.scalar(select(models.Project).where(models.Project.id == project["id"])) is None
        assert db.scalar(select(models.ShareLink).where(models.ShareLink.token == share["token"])) is None
        rows = db.scalars(select(models.AnalyticsEvent)).all()
        assert len(rows) == 2
        assert all(row.user_id is None for row in rows)
        audit = next(row for row in rows if row.name == "account_deleted")
        assert audit.id == body["audit_event_id"]
        assert audit.props["projects_deleted"] == 1


def test_account_deletion_is_scoped_to_authenticated_account(client):
    project = client.post(
        "/api/projects", json={"name": "Alice home", "scene": {}}, headers=ALICE
    ).json()

    # Bob's request creates/deletes only Bob's local account; Alice's project remains intact.
    result = client.delete("/api/account", headers=BOB)
    assert result.status_code == 200
    assert result.json()["projects_deleted"] == 0
    assert client.get(f"/api/projects/{project['id']}", headers=ALICE).status_code == 200


def test_account_deletion_removes_their_leads(client):
    r = client.post("/api/leads", json={"name": "Alice", "phone": "01001234567"}, headers=ALICE)
    assert r.status_code == 201
    client.post("/api/leads", json={"name": "Bob", "phone": "01009876543"}, headers=BOB)
    out = client.delete("/api/account", headers=ALICE).json()
    assert out["leads_deleted"] == 1
    names = [lead["name"] for lead in client.get("/api/leads", headers=BOB).json()]
    assert names == ["Bob"]
