"""The designer agent: prompt budget, tool surface, the no-key stand-in, and the route."""
import json

import pytest
from fastapi.testclient import TestClient

from designer import fake, llm
from designer.prompt import STABLE, build_prompt
from designer.tools import TOOL_NAMES, TOOLS, openai_tools


def test_tool_surface_is_exactly_the_eleven_tools():
    assert TOOL_NAMES == ["recommend_look", "set_look", "set_grade", "list_options", "swap", "set_layout", "fit_budget",
                          "adjust_taste", "never", "pin", "read_bill", "ask_user"]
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


TASTE_SUMMARY = "Plan: 3-bedroom. Look: Sand & Linen (sand-linen). Grade: super_lux. Taste: Warm minimal (a taste design). Sliders light=0.6 bold=-0.3 warm=0.4 (-1…1)."


def test_fake_moves_taste_on_mood_words_for_taste_designs():
    out = fake.run_round(_user("make it a bit warmer"), None, TASTE_SUMMARY)
    assert out["tool_calls"][0]["name"] == "adjust_taste"
    assert out["tool_calls"][0]["arguments"] == {"slider": "warm", "amount": 0.5}
    out = fake.run_round(_user("less busy please"), None, TASTE_SUMMARY)
    assert out["tool_calls"][0]["arguments"]["slider"] == "bold" and out["tool_calls"][0]["arguments"]["amount"] < 0


def test_fake_adds_a_veto_for_never_requests():
    out = fake.run_round(_user("I hate grey, no grey anywhere"), None, TASTE_SUMMARY)
    assert out["tool_calls"][0] == {"id": "fake_never_0", "name": "never", "arguments": {"chip": "grey"}}


def test_fake_keeps_look_designs_on_slot_edits():
    # Without a taste profile, "warmer" still means a warmer option within the look.
    out = fake.run_round(_user("make the reception floor warmer"), None, "Plan: x. Look: Sand & Linen.")
    assert out["tool_calls"][0]["name"] == "list_options"
    # A named piece in a taste design is a slot edit too.
    out = fake.run_round(_user("warmer sofa in the reception"), None, TASTE_SUMMARY)
    assert out["tool_calls"][0]["name"] == "list_options"


def test_fake_answers_bill_questions_from_read_bill():
    out = fake.run_round(_user("how much does the electrical work cost?"))
    assert out["tool_calls"][0] == {"id": "fake_read_bill_0", "name": "read_bill", "arguments": {"trade": "electrical"}}
    out = fake.run_round(_user("how many sockets in the master bedroom?"))
    assert out["tool_calls"][0]["arguments"] == {"room_id": "master"}
    bill = "BILL\nKitchen: EGP 180,168 in materials over 4 lines.\n- KT-01 ..."
    msgs = _user("how much is the kitchen?") + [
        {"role": "assistant", "content": None, "tool_calls": [{"id": "1", "type": "function", "function": {"name": "read_bill", "arguments": "{}"}}]},
        {"role": "tool", "tool_call_id": "1", "name": "read_bill", "content": bill},
    ]
    assert fake.run_round(msgs)["message"] == "Kitchen: EGP 180,168 in materials over 4 lines."
    # Budget commands still go to fit_budget, not the bill.
    assert fake.run_round(_user("fit it into 3 million"))["tool_calls"][0]["name"] == "fit_budget"


# ─── The room designer's model call (/api/designer/spec) ─────────────────────

def test_spec_route_says_when_there_is_no_model(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.delenv("DEV_LLM", raising=False)
    r = client.post("/api/designer/spec", json={"prompt": "design it", "schema": {"type": "object"}}, headers=DEV)
    assert r.status_code == 503


def test_spec_route_returns_the_models_json(client, monkeypatch):
    from designer import spec

    monkeypatch.setenv("OPENROUTER_API_KEY", "k")
    seen = {}

    def fake_ask(prompt, schema, images):
        seen.update(prompt=prompt, images=images)
        return {"json": {"concept": "calm"}, "model": "m", "usage": None}

    monkeypatch.setattr(spec, "ask", fake_ask)
    r = client.post("/api/designer/spec", json={"prompt": "design it", "schema": {"type": "object"}, "images": ["https://x/a.jpg", "file:///etc/passwd"]}, headers=DEV)
    assert r.status_code == 200 and r.json() == {"json": {"concept": "calm"}, "model": "m"}
    # Only https photographs are passed on.
    assert seen["images"] == ["https://x/a.jpg"]


def test_spec_parse_takes_the_object_out_of_a_reply():
    from designer.spec import _parse

    assert _parse('Here it is:\n```json\n{"a": 1}\n```') == {"a": 1}
    assert _parse('{"a": {"b": 2}} trailing') == {"a": {"b": 2}}
    assert _parse('{"a": [1, 2,], "b": {"c": 1,},}') == {"a": [1, 2], "b": {"c": 1}}
