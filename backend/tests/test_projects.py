"""Projects API — CRUD + the ownership guard (no IDOR).

Runs against an isolated in-memory SQLite via a get_session override, so it never touches the
dev database. Dev-mode auth resolves the caller from the X-Dev-User header, which lets one
test act as two different accounts.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import models  # noqa: F401 — register mapped classes
from app import app
from db import Base, get_session


@pytest.fixture()
def client():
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
    # No `with` block: skip the app lifespan so init_db() never hits the real engine.
    yield TestClient(app)
    app.dependency_overrides.clear()


ALICE = {"X-Dev-User": "alice@wright.local"}
BOB = {"X-Dev-User": "bob@wright.local"}


def test_create_list_get(client):
    r = client.post("/api/projects", json={"name": "Sunny 2BR", "scene": {"items": [1]}}, headers=ALICE)
    assert r.status_code == 201
    pid = r.json()["id"]
    assert r.json()["scene"] == {"items": [1]}

    r = client.get("/api/projects", headers=ALICE)
    assert r.status_code == 200
    assert [p["id"] for p in r.json()] == [pid]
    assert "scene" not in r.json()[0]  # summary omits the heavy scene blob

    r = client.get(f"/api/projects/{pid}", headers=ALICE)
    assert r.status_code == 200
    assert r.json()["scene"] == {"items": [1]}


def test_update_snapshots_and_saves(client):
    pid = client.post("/api/projects", json={"scene": {"v": 1}}, headers=ALICE).json()["id"]
    r = client.put(f"/api/projects/{pid}", json={"scene": {"v": 2}, "name": "Renamed"}, headers=ALICE)
    assert r.status_code == 200
    assert r.json()["scene"] == {"v": 2}
    assert r.json()["name"] == "Renamed"
    assert r.json()["schema_version"] == models.CURRENT_SCHEMA_VERSION


def test_update_rejects_stale_project_revision(client):
    initial = {
        "format": "wright-project/2",
        "schemaVersion": 2,
        "graphRevision": 4,
        "graph": {"nodes": {}, "rootNodeIds": []},
    }
    pid = client.post("/api/projects", json={"scene": initial}, headers=ALICE).json()["id"]

    accepted = {**initial, "graphRevision": 5}
    r = client.put(
        f"/api/projects/{pid}",
        json={"scene": accepted, "base_revision": 4},
        headers=ALICE,
    )
    assert r.status_code == 200

    stale = {**initial, "graphRevision": 6}
    r = client.put(
        f"/api/projects/{pid}",
        json={"scene": stale, "base_revision": 4},
        headers=ALICE,
    )
    assert r.status_code == 409
    assert r.json()["detail"] == {
        "message": "project changed in another session",
        "current_revision": 5,
        "base_revision": 4,
    }
    assert client.get(f"/api/projects/{pid}", headers=ALICE).json()["scene"] == accepted


def test_ownership_is_enforced_on_read(client):
    pid = client.post("/api/projects", json={"scene": {"secret": True}}, headers=ALICE).json()["id"]

    # Bob cannot see Alice's project — 404 (existence not leaked), and it's absent from his list.
    assert client.get(f"/api/projects/{pid}", headers=BOB).status_code == 404
    assert client.put(f"/api/projects/{pid}", json={"name": "hijack"}, headers=BOB).status_code == 404
    assert client.delete(f"/api/projects/{pid}", headers=BOB).status_code == 404
    assert client.get("/api/projects", headers=BOB).json() == []

    # Alice still owns it, untouched.
    assert client.get(f"/api/projects/{pid}", headers=ALICE).json()["name"] == "Untitled"


def test_delete(client):
    pid = client.post("/api/projects", json={}, headers=ALICE).json()["id"]
    assert client.delete(f"/api/projects/{pid}", headers=ALICE).status_code == 204
    assert client.get(f"/api/projects/{pid}", headers=ALICE).status_code == 404
