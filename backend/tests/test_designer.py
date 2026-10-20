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


# ─── The free allowance and the day's budget (services/allowance.py) ─────────

def _model(monkeypatch, usage=None):
    from designer import spec

    monkeypatch.setenv("OPENROUTER_API_KEY", "k")
    monkeypatch.setattr(spec, "ask", lambda prompt, schema, images: {"json": {"concept": "calm"}, "model": "m", "usage": usage})


def _ask(client, purpose, who="allow@wright.local"):
    return client.post("/api/designer/spec", json={"prompt": "p", "schema": {"type": "object"}, "purpose": purpose}, headers={"X-Dev-User": who})


def test_free_allowance_counts_rooms_and_changes_for_the_life_of_the_account(client, monkeypatch):
    import config

    _model(monkeypatch)
    monkeypatch.setattr(config, "RATE_PER_MIN", 0)
    monkeypatch.setattr(config, "FREE_ROOM_DESIGNS", 2)
    monkeypatch.setattr(config, "FREE_ROOM_CHANGES", 1)
    who = "rooms@wright.local"
    assert _ask(client, "plan", who).status_code == 200
    assert _ask(client, "choose", who).status_code == 200  # the same design's second call is not a room
    assert _ask(client, "plan", who).status_code == 200
    third = _ask(client, "plan", who)
    assert third.status_code == 402 and third.json()["detail"]["code"] == "rooms" and third.json()["detail"]["limit"] == 2
    assert _ask(client, "revise", who).status_code == 200
    over = _ask(client, "revise", who)
    assert over.status_code == 402 and over.json()["detail"]["code"] == "changes"
    a = client.get("/api/designer/allowance", headers={"X-Dev-User": who}).json()
    assert a["rooms"] == {"used": 2, "limit": 2} and a["changes"] == {"used": 1, "limit": 1}
    # Another account is untouched.
    assert _ask(client, "plan", "other@wright.local").status_code == 200


def test_follow_up_calls_need_a_design_or_change_before_them(client, monkeypatch):
    import config

    _model(monkeypatch)
    monkeypatch.setattr(config, "RATE_PER_MIN", 0)
    assert _ask(client, "choose", "steps@wright.local").status_code == 429


def test_the_days_budget_turns_the_designer_off_and_cost_is_recorded(client, monkeypatch):
    import config
    from services.allowance import cost_usd

    monkeypatch.setattr(config, "RATE_PER_MIN", 0)
    monkeypatch.setattr(config, "FREE_ROOM_DESIGNS", 50)
    monkeypatch.setattr(config, "DESIGNER_BUDGET_USD_PER_DAY", 0.5)
    # 100k tokens in and 10k out at list price ($3 / $15 per million) is 45 cents; a provider's own figure wins.
    assert cost_usd({"usage": {"prompt_tokens": 100_000, "completion_tokens": 10_000}}) == 0.45
    assert cost_usd({"usage": {"prompt_tokens": 100_000, "completion_tokens": 10_000, "cost": 0.2}}) == 0.2
    assert cost_usd({"usage": None}) is None
    _model(monkeypatch, {"prompt_tokens": 100_000, "completion_tokens": 10_000})
    who = "budget@wright.local"
    assert _ask(client, "plan", who).status_code == 200
    assert _ask(client, "plan", who).status_code == 200
    # 90 cents spent against a 50 cent day: the route says "no model" and the app lays out its stand-in.
    assert _ask(client, "plan", who).status_code == 503


def test_a_guest_gets_one_real_room_then_is_asked_to_sign_in(monkeypatch):
    import config
    import models
    from fastapi import HTTPException
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool
    from db import Base
    from services.allowance import enforce_allowance

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine, expire_on_commit=False)()
    guest = models.User(email="g@anon.wright.local", auth_provider="anonymous")
    db.add(guest)
    db.commit()
    monkeypatch.setattr(config, "FREE_GUEST_ROOM_DESIGNS", 1)
    monkeypatch.setattr(config, "FREE_GUEST_ROOM_CHANGES", 1)

    enforce_allowance(db, guest, "plan")  # the first room: no sign-in
    db.add(models.UsageEvent(user_id=guest.id, kind="room_design"))
    db.commit()
    enforce_allowance(db, guest, "choose")  # its own follow-up call
    with pytest.raises(HTTPException) as err:
        enforce_allowance(db, guest, "plan")
    assert err.value.status_code == 401 and err.value.detail["code"] == "signin"
    enforce_allowance(db, guest, "revise")  # a change to the first room
    db.add(models.UsageEvent(user_id=guest.id, kind="room_change"))
    db.commit()
    with pytest.raises(HTTPException) as err:
        enforce_allowance(db, guest, "revise")
    assert err.value.status_code == 401
    monkeypatch.setattr(config, "QUOTAS_ENABLED", False)
    enforce_allowance(db, guest, "plan")  # quotas off: no gate


def test_a_refused_request_with_photographs_is_retried_without_them(monkeypatch):
    from designer import spec
    from resolver.errors import ResolverFailure

    monkeypatch.setenv("OPENROUTER_API_KEY", "k")
    calls = []

    def fake(prompt, schema, images):
        calls.append(len(images))
        if images:
            raise ResolverFailure("provider_request", "refused", status_code=400)
        return {"json": {"concept": "calm"}, "model": "m", "usage": None}

    monkeypatch.setattr(spec, "_openrouter", fake)
    assert spec.ask("p", {}, ["https://a/1.jpg", "https://a/2.jpg"])["json"] == {"concept": "calm"}
    assert calls == [2, 0]
    # A refusal that isn't about the request (credit, auth) is not retried.
    monkeypatch.setattr(spec, "_openrouter", lambda *a: (_ for _ in ()).throw(ResolverFailure("provider_credits", "no credit", status_code=402)))
    with pytest.raises(ResolverFailure):
        spec.ask("p", {}, ["https://a/1.jpg"])


def test_photograph_addresses_are_made_valid():
    from designer.spec import _clean_url

    assert _clean_url("https://shop.store/up/ONIX 60.5×121-Large.jpg") == "https://shop.store/up/ONIX%2060.5%C3%97121-Large.jpg"
    assert _clean_url("https://cdn.shopify.com/a/b.jpg?v=12&w=800") == "https://cdn.shopify.com/a/b.jpg?v=12&w=800"
    assert _clean_url("https://x.com/already%20encoded.jpg") == "https://x.com/already%20encoded.jpg"
