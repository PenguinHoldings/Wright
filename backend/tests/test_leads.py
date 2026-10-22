"""Leads — "make this real": any visitor can leave one (rate-limited), only reviewers can list them."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import config
import models  # noqa: F401
from app import app
from db import Base, get_session

ALICE = {"X-Dev-User": "alice@wright.local"}
DESIGN = {"version": 1, "plan": "compound-3br-165", "look": "sand-linen", "grade": "super_lux", "designer": True, "rooms": {}}


@pytest.fixture()
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, expire_on_commit=False)

    def _override():
        s = TestSession()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_session] = _override
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_a_visitor_leaves_a_lead_with_their_design(client):
    r = client.post("/api/leads", json={"name": " Nour  K ", "phone": "+20 100 123 4567", "area": "New Cairo", "wants": "furniture", "timing": "this month", "design": DESIGN}, headers=ALICE)
    assert r.status_code == 201
    leads = client.get("/api/leads", headers=ALICE).json()  # development: anyone is a reviewer
    assert leads[0]["name"] == "Nour K" and leads[0]["phone"] == "+20 100 123 4567" and leads[0]["wants"] == "furniture"
    assert "design" not in leads[0] and "user_id" not in leads[0]


@pytest.mark.parametrize("bad", [
    {"name": "", "phone": "01001234567"},
    {"name": "Nour", "phone": "call me"},
    {"name": "Nour", "phone": "01001234567", "wants": "a yacht"},
    {"name": "Nour", "phone": "01001234567", "design": {"x": "y" * 250_000}},
])
def test_bad_leads_are_refused(client, bad):
    assert client.post("/api/leads", json=bad, headers=ALICE).status_code in (413, 422)


def test_leads_are_rate_limited_per_visitor(client, monkeypatch):
    monkeypatch.setitem(config.QUOTA_PER_DAY, "lead", 2)
    monkeypatch.setattr(config, "RATE_PER_MIN", 0)
    lead = {"name": "Nour", "phone": "01001234567"}
    assert client.post("/api/leads", json=lead, headers=ALICE).status_code == 201
    assert client.post("/api/leads", json=lead, headers=ALICE).status_code == 201
    assert client.post("/api/leads", json=lead, headers=ALICE).status_code == 429


def test_only_reviewers_list_leads_in_production(client, monkeypatch):
    from fastapi import HTTPException
    from routes.reviews import require_reviewer

    monkeypatch.setattr(config, "APP_ENV", "production")
    monkeypatch.setattr(config, "REVIEWER_EMAILS", ["owner@wright.local"])
    with pytest.raises(HTTPException) as err:
        require_reviewer(models.User(email="stranger@x.com"))
    assert err.value.status_code == 403
    assert require_reviewer(models.User(email="owner@wright.local")).email == "owner@wright.local"


def test_a_quote_request_keeps_a_snapshot_of_the_unit_plan_and_its_swaps():
    """The unit page's "Get 3 quotes": compound, unit, tier, every swap and the total travel with the lead."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, expire_on_commit=False)

    def _override():
        s = TestSession()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_session] = _override
    try:
        snapshot = {"kind": "unit-quotes", "compound": "mv-icity-new-cairo", "unit": "3br-155", "tier": "comfort", "choices": "3.2-a.1", "total": 755482, "lang": "ar", "url": "/c/mv-icity-new-cairo/3br-155", "handover": "2027-03"}
        r = TestClient(app).post("/api/leads", json={"name": "Nour", "phone": "01012345678", "area": "Mountain View iCity New Cairo", "wants": "finishing", "timing": "2027-03", "design": snapshot})
        assert r.status_code == 201
        with TestSession() as db:
            lead = db.query(models.Lead).one()
            assert lead.design == snapshot and lead.timing == "2027-03" and lead.wants == "finishing" and lead.area.startswith("Mountain View")
    finally:
        app.dependency_overrides.clear()
