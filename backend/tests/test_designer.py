"""The designer agent: prompt budget, tool surface, the no-key stand-in, and the route."""
import json

import pytest
from fastapi.testclient import TestClient

from designer import fake, llm
from designer.prompt import STABLE, build_prompt
from designer.tools import TOOL_NAMES, TOOLS, openai_tools


def test_tool_surface_is_exactly_the_eight_tools():
    assert TOOL_NAMES == ["recommend_look", "set_look", "set_grade", "list_options", "swap", "set_layout", "fit_budget", "ask_user"]
    for t in openai_tools():
        assert t["type"] == "function" and t["function"]["parameters"]["type"] == "object"
    json.dumps(TOOLS)


def test_prompt_stays_under_budget():
    # ~4 chars per token; the stable prefix + tools must stay small and cacheable.
    assert len(STABLE) / 4 < 1500
    p = build_prompt("Plan: x", 2_000_000, "Reception sofa")
    assert "EGP 2,000,000" in p.volatile and "Reception sofa" in p.volatile


DEV = {"X-Dev-User": "tester@wright.local"}


def _user(text):
    return [{"role": "user", "content": text}]


def test_fake_switches_look():
    out = fake.run_round(_user("can we switch to neo-classic?"))
    assert out["tool_calls"][0]["name"] == "set_look"
    assert out["tool_calls"][0]["arguments"] == {"look_id": "neo-classic"}


def test_fake_fits_budget_with_priorities():
    out = fake.run_round(_user("fit it into 3.2 million, spend on the kitchen"))
    call = out["tool_calls"][0]
    assert call["name"] == "fit_budget"
    assert call["arguments"]["budget_egp"] == 3_200_000
    assert "kitchen" in call["arguments"]["priorities"]


def test_fake_two_round_swap_reads_list_options_results():
    first = fake.run_round(_user("make the reception floor warmer"))
    assert first["tool_calls"][0]["name"] == "list_options"
    listing = "OPTIONS room=reception target=floor current=a.floor.1\n- a.floor.1 | Cool grey | EGP 500 | Ceramica\n- a.floor.2 | Warm oak plank | EGP 800 | estimate\n"
    history = _user("make the reception floor warmer") + [
        {"role": "assistant", "content": None, "tool_calls": [{"id": "1", "type": "function", "function": {"name": "list_options", "arguments": "{}"}}]},
        {"role": "tool", "tool_call_id": "1", "name": "list_options", "content": listing},
    ]
    second = fake.run_round(history)
    assert second["tool_calls"][0]["name"] == "swap"
    assert second["tool_calls"][0]["arguments"]["option_id"] == "a.floor.2"


def test_fake_is_honest_about_unknown_requests():
    out = fake.run_round(_user("paint a mural of my cat"))
    assert out["tool_calls"] == [] and "try" in out["message"]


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


def test_route_uses_the_stand_in_without_a_key(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    r = client.post("/api/designer", json={"messages": _user("go boho"), "design_summary": "Plan: x"}, headers=DEV)
    assert r.status_code == 200
    body = r.json()
    assert body["model"] == "wright-fake" and body["tool_calls"][0]["name"] == "set_look"


def test_route_rejects_empty_conversations(client):
    assert client.post("/api/designer", json={"messages": []}, headers=DEV).status_code == 422


def test_route_maps_provider_failures(client, monkeypatch):
    from resolver.errors import ResolverFailure
    monkeypatch.setenv("OPENROUTER_API_KEY", "k")
    monkeypatch.setattr(llm, "run_round", lambda *a, **k: (_ for _ in ()).throw(ResolverFailure("provider_error", "The AI service failed.", status_code=502)))
    r = client.post("/api/designer", json={"messages": _user("hi")}, headers=DEV)
    assert r.status_code == 502 and r.json()["detail"] == "The AI service failed."


def test_fake_answers_taste_questions_with_recommendations():
    out = fake.run_round(_user("which look suits me? I love rattan and plants"))
    call = out["tool_calls"][0]
    assert call["name"] == "recommend_look"
    assert call["arguments"]["ranked"][0]["look_id"] == "boho"
