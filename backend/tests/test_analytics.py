"""Funnel aggregation (Stage E read side) — distinct-session counts + conversion vs the top."""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import models
from db import Base
from services.analytics import funnel_summary


@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with Session() as s:
        yield s


def _ev(session_id, name):
    return models.AnalyticsEvent(session_id=session_id, name=name, props={})


def test_counts_distinct_sessions_and_conversion(db):
    db.add_all([
        # session A: full funnel through render
        _ev("a", "home_viewed"), _ev("a", "unit_chosen"), _ev("a", "look_chosen"),
        _ev("a", "option_swapped"), _ev("a", "option_swapped"), _ev("a", "book_opened"),
        # session B: viewed + created, then dropped
        _ev("b", "home_viewed"), _ev("b", "unit_chosen"),
        # session C: only viewed
        _ev("c", "home_viewed"),
        # session D: a stranger opening a share link (top-of-funnel has no home_viewed)
        _ev("d", "share_opened"),
    ])
    db.commit()

    s = funnel_summary(db)
    steps = {x["name"]: x for x in s["steps"]}

    assert steps["home_viewed"]["sessions"] == 3           # a, b, c
    assert steps["unit_chosen"]["sessions"] == 2        # a, b
    assert steps["option_swapped"]["sessions"] == 1             # a only, and only ONCE despite 2 events
    assert steps["book_opened"]["sessions"] == 1
    assert steps["share_created"]["sessions"] == 0
    assert steps["share_opened"]["sessions"] == 1          # d

    assert steps["home_viewed"]["pct_of_top"] == 100.0
    assert steps["unit_chosen"]["pct_of_top"] == round(100 * 2 / 3, 1)
    assert s["total_sessions"] == 4                          # a, b, c, d
    assert s["total_events"] == 10


def test_empty_log_is_safe(db):
    s = funnel_summary(db)
    assert s["total_sessions"] == 0
    assert s["steps"][0]["pct_of_top"] is None  # no divide-by-zero


def test_the_unit_page_funnel_by_compound_unit_and_language_over_a_date_range(db):
    from datetime import datetime, timezone

    from scripts.funnel import UNIT_STEPS, unit_funnel

    oct20, oct22 = datetime(2026, 10, 20, 12, tzinfo=timezone.utc), datetime(2026, 10, 22, 12, tzinfo=timezone.utc)

    def ev(sid, name, at, **props):
        return models.AnalyticsEvent(session_id=sid, name=name, props={"lang": "ar", **props}, created_at=at)

    icity = {"compound": "mv-icity-new-cairo", "unit": "3br-155"}
    db.add_all([
        ev("a", "unit_view", oct20, **icity), ev("a", "room_open", oct20, **icity), ev("a", "room_open", oct20, **icity), ev("a", "lead_submit", oct20, **icity),
        ev("b", "unit_view", oct20, compound="botanica", unit="05-3br", lang="en"),
        ev("c", "unit_view", oct22, **icity),
    ])
    db.commit()
    assert "room_open" in UNIT_STEPS and "list_open" in UNIT_STEPS

    by_unit = unit_funnel(db, None, None, "unit")
    assert by_unit["mv-icity-new-cairo/3br-155"]["unit_view"] == 2 and by_unit["mv-icity-new-cairo/3br-155"]["room_open"] == 1
    assert by_unit["botanica/05-3br"]["lead_submit"] == 0
    assert unit_funnel(db, None, None, "lang")["en"]["unit_view"] == 1
    day = unit_funnel(db, datetime(2026, 10, 20, tzinfo=timezone.utc), datetime(2026, 10, 21, tzinfo=timezone.utc), "compound")
    assert day["mv-icity-new-cairo"]["unit_view"] == 1 and day["mv-icity-new-cairo"]["lead_submit"] == 1
