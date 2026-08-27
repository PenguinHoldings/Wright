"""Analytics API (Stage E) — funnel ingest + the server-side share-open signal."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import models  # noqa: F401 — register mapped classes
from app import app
from db import Base, get_session


@pytest.fixture()
def ctx():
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
    yield TestClient(app), TestSession
    app.dependency_overrides.clear()


ALICE = {"X-Dev-User": "alice@wright.local"}


def test_ingest_batch_anonymous(ctx):
    client, Session = ctx
    r = client.post("/api/events", json={
        "session_id": "sess-abc",
        "events": [{"name": "home_viewed"}, {"name": "chat_sent", "props": {"len": 12}}],
    })
    assert r.status_code == 204
    with Session() as s:
        rows = s.scalars(select(models.AnalyticsEvent)).all()
        assert {e.name for e in rows} == {"home_viewed", "chat_sent"}
        assert all(e.user_id is None for e in rows)  # anonymous
        assert next(e for e in rows if e.name == "chat_sent").props == {"len": 12}


def test_ingest_attributes_logged_in_user(ctx):
    client, Session = ctx
    client.post("/api/events", json={"session_id": "s1", "events": [{"name": "render_done"}]}, headers=ALICE)
    with Session() as s:
        e = s.scalar(select(models.AnalyticsEvent).where(models.AnalyticsEvent.name == "render_done"))
        assert e.user_id is not None


def test_batch_and_props_are_capped(ctx):
    client, Session = ctx
    big = {f"k{i}": i for i in range(50)}          # > MAX_PROPS_KEYS
    big["blob"] = "x" * 5000                        # value truncated
    client.post("/api/events", json={
        "session_id": "s2",
        "events": [{"name": "chat_sent", "props": big}] * 100,  # > MAX_BATCH
    })
    with Session() as s:
        rows = s.scalars(select(models.AnalyticsEvent)).all()
        assert len(rows) <= 25                      # MAX_BATCH
        assert len(rows[0].props) <= 20             # MAX_PROPS_KEYS
        assert len(rows[0].props.get("blob", "")) <= 200


def test_share_open_records_event(ctx):
    client, Session = ctx
    # Create a share as Alice, then open it anonymously → server logs share_opened.
    created = client.post("/api/share", json={
        "image_url": "https://example.test/r.jpg", "title": "A room",
    }, headers=ALICE)
    assert created.status_code == 201
    token = created.json()["token"]

    assert client.get(f"/api/share/{token}").status_code == 200
    with Session() as s:
        n = s.scalar(select(func.count()).select_from(models.AnalyticsEvent).where(
            models.AnalyticsEvent.name == "share_opened"
        ))
        assert n == 1
