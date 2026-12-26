"""POST /api/render spends FAL credit, so it needs a signed-in user and counts to their limit."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import auth
import config
from app import app
from db import Base, get_session
from routes import render as render_route

BODY = {"description": "a room"}


@pytest.fixture
def paid_calls(monkeypatch):
    """Counts what would have been paid renders."""
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    make = sessionmaker(bind=engine)

    def session():
        with make() as s:
            yield s

    calls = []
    monkeypatch.setattr(render_route, "render_scene", lambda *a: calls.append(a) or "https://x/r.jpg")
    monkeypatch.setattr(config, "QUOTAS_ENABLED", True)
    monkeypatch.setattr(config, "QUOTA_PER_DAY", {"render": 2})
    app.dependency_overrides[get_session] = session
    yield calls
    app.dependency_overrides.pop(get_session)


def test_a_stranger_cannot_render(paid_calls, monkeypatch):
    monkeypatch.setattr(auth, "APP_ENV", "production")
    assert TestClient(app).post("/api/render", json=BODY).status_code == 401
    assert paid_calls == []


def test_renders_stop_at_the_daily_limit_for_each_user(paid_calls):
    client = TestClient(app)
    post = lambda who: client.post("/api/render", json=BODY, headers={"X-Dev-User": who}).status_code
    assert [post("a@test") for _ in range(3)] == [200, 200, 429]
    assert post("b@test") == 200
    assert len(paid_calls) == 3
