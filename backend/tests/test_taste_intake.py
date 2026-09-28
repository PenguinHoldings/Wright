"""The taste intake API without a model: the scripted interview and the empty brief."""
import pytest
from fastapi.testclient import TestClient

from taste import interview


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


def test_opening_is_a_question_with_tap_answers(client):
    r = client.get("/api/taste/interview/opening")
    assert r.status_code == 200
    assert r.json()["reply"].endswith("?") and len(r.json()["quick"]) >= 2


def test_scripted_interview_reads_answers_and_ends(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.delenv("TASTE_LLM", raising=False)
    msgs = [{"role": "designer", "text": interview.OPENING["reply"]}, {"role": "person", "text": "My grandmother's flat, full of sun and warm wood"}]
    r = client.post("/api/taste/interview", json={"messages": msgs})
    body = r.json()
    assert r.status_code == 200 and body["model"] == "wright-script" and not body["done"]
    tokens = {s["token"] for s in body["signals"]}
    assert {"lightness:+", "temperature:+"} <= tokens
    assert all(s["token"] in interview.TOKENS for s in body["signals"])
    for i, text in enumerate(["too dark", "formal guests often", "like a hotel suite", "nothing, fresh start", "grey and gold"]):
        msgs += [{"role": "designer", "text": body["reply"]}, {"role": "person", "text": text}]
        body = client.post("/api/taste/interview", json={"messages": msgs}).json()
    assert body["done"] and body["quick"] == []
    assert set(body["vetoes"]) == {"grey", "gold"}


def test_brief_without_a_model_is_left_to_the_browser(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.delenv("TASTE_LLM", raising=False)
    assert client.post("/api/taste/brief", json={"evidence": "loves warm wood"}).status_code == 204


def test_model_output_is_cleaned_to_the_vocabulary():
    out = interview.clean({"reply": "Hi?", "quick": ["a"], "signals": [{"token": "lightness:+", "sign": 1, "strength": 0.7, "quote": "sun"}, {"token": "bogus", "sign": 1, "strength": 1, "quote": "x"}],
                           "rooms": [{"room": "master", "feel": "calm"}, {"room": "attic", "feel": "?"}], "anchors": [], "keep": [], "vetoes": ["grey", "nope"], "life": ["pets"], "done": False}, turns=6)
    assert [s["token"] for s in out["signals"]] == ["lightness:+"]
    assert out["vetoes"] == ["grey"] and [r["room"] for r in out["rooms"]] == ["master"]
    assert out["done"] and out["quick"] == []
