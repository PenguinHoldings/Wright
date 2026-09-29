"""Senior designer sign-off: submit a designed room, review it with markups, revise as a new version."""
import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    import models  # noqa: F401 — register mapped classes
    from app import app
    from db import Base, get_session

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def _override():
        s = Session()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_session] = _override
    yield TestClient(app)
    app.dependency_overrides.clear()


DESIGN = {"version": 1, "plan": "compound-3br-165", "look": "sand-linen", "grade": "super_lux", "rooms": {"reception": {"arrangement": {"placements": []}}}}


def test_submit_review_and_revise(client):
    r = client.post("/api/reviews", json={"title": "Laila — Reception", "brief": "Sun-washed calm", "room_id": "reception", "kit_id": "zamalek-light", "design": DESIGN, "agent_note": "A salon toward the light."})
    assert r.status_code == 200
    first = r.json()
    assert first["status"] == "pending" and first["version"] == 1

    queue = client.get("/api/reviews", params={"status": "pending"}).json()["reviews"]
    assert [x["id"] for x in queue] == [first["id"]]
    assert "design" not in queue[0]  # the queue is light; open one for the design

    # Changes need something to change.
    assert client.post(f"/api/reviews/{first['id']}/verdict", json={"status": "changes"}).status_code == 422
    v = client.post(f"/api/reviews/{first['id']}/verdict", json={
        "status": "changes", "reviewer": "Senior designer",
        "markups": [{"note": "Pull the chairs 20 cm toward the sofa", "piece": "chair_l", "view": "plan"}, {"note": "Too many chairs at the table ends", "view": "camera", "x": 0.7, "y": 0.6}],
        "note": "Good bones; tighten the salon.",
    }).json()
    assert v["status"] == "changes" and len(v["markups"]) == 2 and v["reviewed_at"]
    # A verdict is final for its version.
    assert client.post(f"/api/reviews/{first['id']}/verdict", json={"status": "approved"}).status_code == 409

    second = client.post("/api/reviews", json={"title": "Laila — Reception", "room_id": "reception", "design": DESIGN, "agent_note": "Chairs pulled in.", "parent_id": first["id"]}).json()
    assert second["version"] == 2 and second["parent_id"] == first["id"]
    ok = client.post(f"/api/reviews/{second['id']}/verdict", json={"status": "approved"}).json()
    assert ok["status"] == "approved"
    assert client.get(f"/api/reviews/{second['id']}").json()["design"]["plan"] == "compound-3br-165"


def test_reviewers_only_in_production(client, monkeypatch):
    import config
    monkeypatch.setattr(config, "APP_ENV", "production")
    monkeypatch.setattr(config, "REVIEWER_EMAILS", ["senior@studio.example"])
    from routes import reviews

    class U:
        email = "someone@else.example"
        name = "x"
    with pytest.raises(Exception) as e:
        reviews.require_reviewer(U())  # type: ignore[arg-type]
    assert "403" in str(e.value.status_code)  # type: ignore[attr-defined]
    U.email = "Senior@Studio.example"
    assert reviews.require_reviewer(U()) is not None  # type: ignore[arg-type]
