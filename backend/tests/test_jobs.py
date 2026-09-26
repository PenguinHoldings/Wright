"""Async job layer — lifecycle, idempotency, ownership, error path, and usage logging.

Runs jobs INLINE against an isolated in-memory SQLite (jobs.session_factory pointed at the
test DB), with a fake render handler so no real FAL call happens.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import jobs as jobs_module
import models  # noqa: F401 — register mapped classes
from app import app
from db import Base, get_session

ALICE = {"X-Dev-User": "alice@wright.local"}
BOB = {"X-Dev-User": "bob@wright.local"}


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
    orig_factory, orig_inline = jobs_module.session_factory, jobs_module.INLINE
    jobs_module.session_factory = TestSession
    jobs_module.INLINE = True
    try:
        yield TestClient(app), TestSession
    finally:
        app.dependency_overrides.clear()
        jobs_module.session_factory = orig_factory
        jobs_module.INLINE = orig_inline


def test_render_job_runs_and_logs_usage(ctx, monkeypatch):
    client, TestSession = ctx
    calls = {"n": 0}

    def fake_render(params):
        calls["n"] += 1
        return {"image_url": "https://cdn/r.jpg", "mode": "text"}

    monkeypatch.setitem(jobs_module.HANDLERS, "render", fake_render)

    r = client.post("/api/jobs/render", json={"description": "a sunny room"}, headers=ALICE)
    assert r.status_code == 202
    body = r.json()
    assert body["status"] == "done"
    assert body["result"]["image_url"] == "https://cdn/r.jpg"
    assert calls["n"] == 1

    # A completed job logs exactly one usage event for the owner.
    with TestSession() as s:
        events = list(s.scalars(select(models.UsageEvent)))
        assert len(events) == 1
        assert events[0].kind == "render"


def test_idempotency_key_dedups(ctx, monkeypatch):
    client, _ = ctx
    calls = {"n": 0}
    monkeypatch.setitem(
        jobs_module.HANDLERS, "render", lambda p: (calls.__setitem__("n", calls["n"] + 1) or {"image_url": "x"})
    )

    a = client.post("/api/jobs/render", json={"description": "r", "idempotency_key": "k1"}, headers=ALICE)
    b = client.post("/api/jobs/render", json={"description": "r", "idempotency_key": "k1"}, headers=ALICE)
    assert a.json()["id"] == b.json()["id"]  # same job returned
    assert calls["n"] == 1                    # handler ran once, not twice — no double-bill


def test_ownership_enforced_on_read(ctx, monkeypatch):
    client, _ = ctx
    monkeypatch.setitem(jobs_module.HANDLERS, "render", lambda p: {"image_url": "x"})
    jid = client.post("/api/jobs/render", json={"description": "r"}, headers=ALICE).json()["id"]
    assert client.get(f"/api/jobs/{jid}", headers=BOB).status_code == 404
    assert client.get(f"/api/jobs/{jid}", headers=ALICE).status_code == 200


def test_failure_is_recorded_on_the_job(ctx, monkeypatch):
    client, _ = ctx

    def boom(params):
        raise RuntimeError("fal exploded")

    monkeypatch.setitem(jobs_module.HANDLERS, "render", boom)
    r = client.post("/api/jobs/render", json={"description": "r"}, headers=ALICE)
    assert r.status_code == 202
    assert r.json()["status"] == "error"
    assert "fal exploded" in r.json()["error"]


def test_render_without_fal_returns_the_capture_honestly(ctx, monkeypatch):
    client, _ = ctx
    monkeypatch.delenv("FAL_KEY", raising=False)
    r = client.post("/api/jobs/render", json={
        "description": "Reception", "look_id": "sand-linen", "render_style": "soft daylight",
        "viewport_image_url": "/api/uploads/user-content/abc.webp",
    }, headers=ALICE)
    assert r.status_code == 202
    body = r.json()
    assert body["status"] == "done"
    assert body["result"]["mode"] == "capture"
    assert body["result"]["image_url"] == "/api/uploads/user-content/abc.webp"


def test_render_uses_the_look_style_with_fal(ctx, monkeypatch):
    client, _ = ctx
    monkeypatch.setenv("FAL_KEY", "k")
    seen = {}

    def fake_viewport(description, image_url, profile, refs, hint):
        seen["style"] = profile["render_style_prompt"]
        return "https://fal/out.jpg"

    import render.fal as fal
    monkeypatch.setattr(fal, "render_from_viewport", fake_viewport)
    monkeypatch.setattr("job_handlers.persist_external_url", lambda url, key_prefix="": url)
    r = client.post("/api/jobs/render", json={
        "description": "Reception", "look_id": "boho", "render_style": "warm afternoon sun",
        "viewport_image_url": "https://x/cap.webp",
    }, headers=ALICE)
    assert r.json()["result"]["image_url"] == "https://fal/out.jpg"
    assert seen["style"] == "warm afternoon sun"
