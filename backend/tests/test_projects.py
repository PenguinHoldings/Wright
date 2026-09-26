"""Projects API — CRUD + the ownership guard (no IDOR).

Runs against an isolated in-memory SQLite via a get_session override, so it never touches the
dev database. Dev-mode auth resolves the caller from the X-Dev-User header, which lets one
test act as two different accounts.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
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
    test_client = TestClient(app)
    test_client._wright_test_session = TestSession
    yield test_client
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
    assert r.json()[0]["graph_revision"] == 0
    assert r.json()[0]["domain_revision"] == 0
    assert r.json()[0]["room_count"] == 0

    r = client.get(f"/api/projects/{pid}", headers=ALICE)
    assert r.status_code == 200
    assert r.json()["scene"] == {"items": [1]}


def test_list_projects_exposes_lightweight_home_progress(client):
    scene = {
        "format": "wright-project/2",
        "graphRevision": 7,
        "graph": {"nodes": {"z1": {"type": "zone"}, "z2": {"type": "zone"}, "w": {"type": "wall"}}},
        "brief": {"targetBudgetEgp": 950000},
        "unresolved": [{"id": "u1"}],
    }
    client.post("/api/projects", json={"name": "New Cairo home", "scene": scene}, headers=ALICE)
    summary = client.get("/api/projects", headers=ALICE).json()[0]
    assert summary["graph_revision"] == 7
    assert summary["room_count"] == 2
    assert summary["unresolved_count"] == 1
    assert summary["budget_egp"] == 950000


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


@pytest.mark.parametrize(
    ("document_format", "schema_version", "expected_graph", "expected_domain"),
    [("wright-project/2", 2, 3, 0), ("wright-project/3", 3, 2, 5)],
)
def test_rename_updates_the_canonical_document_revision(
    client, document_format, schema_version, expected_graph, expected_domain
):
    initial = {
        "format": document_format,
        "schemaVersion": schema_version,
        "graphRevision": 2,
        "domainRevision": 4 if document_format == "wright-project/3" else 0,
        "graph": {"nodes": {}, "rootNodeIds": []},
        "meta": {"name": "Old name", "createdAt": "2026-09-01T00:00:00Z", "updatedAt": "2026-09-01T00:00:00Z"},
    }
    pid = client.post("/api/projects", json={"name": "Old name", "scene": initial}, headers=ALICE).json()["id"]
    renamed = client.put(
        f"/api/projects/{pid}",
        json={
            "name": "Family home",
            "base_revision": 2,
            **({"base_domain_revision": 4} if document_format == "wright-project/3" else {}),
        },
        headers=ALICE,
    )
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Family home"
    assert renamed.json()["scene"]["meta"]["name"] == "Family home"
    assert renamed.json()["scene"]["graphRevision"] == expected_graph
    assert renamed.json()["scene"].get("domainRevision", 0) == expected_domain
    assert renamed.json()["scene"]["meta"]["syncedGraphRevision"] == expected_graph
    if document_format == "wright-project/3":
        assert renamed.json()["scene"]["meta"]["syncedDomainRevision"] == expected_domain

    stale = client.put(
        f"/api/projects/{pid}",
        json={
            "name": "Stale name",
            "base_revision": 2,
            **({"base_domain_revision": 4} if document_format == "wright-project/3" else {}),
        },
        headers=ALICE,
    )
    assert stale.status_code == 409


def test_v3_update_rejects_stale_domain_revision_even_when_graph_matches(client):
    initial = {
        "format": "wright-project/3",
        "schemaVersion": 3,
        "graphRevision": 2,
        "domainRevision": 4,
        "graph": {"nodes": {}, "rootNodeIds": []},
        "meta": {"name": "Home"},
    }
    pid = client.post("/api/projects", json={"scene": initial}, headers=ALICE).json()["id"]
    accepted = {**initial, "domainRevision": 5}
    assert client.put(
        f"/api/projects/{pid}",
        json={"scene": accepted, "base_revision": 2, "base_domain_revision": 4},
        headers=ALICE,
    ).status_code == 200

    stale = client.put(
        f"/api/projects/{pid}",
        json={
            "scene": {**accepted, "domainRevision": 6},
            "base_revision": 2,
            "base_domain_revision": 4,
        },
        headers=ALICE,
    )
    assert stale.status_code == 409
    assert stale.json()["detail"] == {
        "message": "project changed in another session",
        "current_revision": 2,
        "base_revision": 2,
        "current_domain_revision": 5,
        "base_domain_revision": 4,
    }


def test_v3_update_requires_both_revision_preconditions(client):
    initial = {
        "format": "wright-project/3",
        "schemaVersion": 3,
        "graphRevision": 1,
        "domainRevision": 1,
        "graph": {"nodes": {}, "rootNodeIds": []},
    }
    pid = client.post("/api/projects", json={"scene": initial}, headers=ALICE).json()["id"]
    response = client.put(
        f"/api/projects/{pid}",
        json={"scene": {**initial, "domainRevision": 2}, "base_revision": 1},
        headers=ALICE,
    )
    assert response.status_code == 409
    assert response.json()["detail"] == {"message": "base domain revision required"}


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


def test_project_delete_removes_shares_and_leaves_audit_event(client):
    project = client.post(
        "/api/projects", json={"name": "Disposable home", "scene": {"private": True}}, headers=ALICE
    ).json()
    share = client.post(
        "/api/share",
        json={"image_url": "https://cdn.example/private-render.jpg", "project_id": project["id"]},
        headers=ALICE,
    ).json()

    assert client.delete(f"/api/projects/{project['id']}", headers=ALICE).status_code == 204
    assert client.get(f"/api/share/{share['token']}").status_code == 404

    with client._wright_test_session() as db:
        assert db.scalar(select(models.Project).where(models.Project.id == project["id"])) is None
        assert db.scalar(select(models.ShareLink).where(models.ShareLink.token == share["token"])) is None
        event = db.scalar(
            select(models.AnalyticsEvent).where(
                models.AnalyticsEvent.name == "project_deleted",
                models.AnalyticsEvent.props["project_id"].as_string() == project["id"],
            )
        )
        assert event is not None
        assert event.props["share_links_deleted"] == 1
