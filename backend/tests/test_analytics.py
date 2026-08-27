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
        _ev("a", "home_viewed"), _ev("a", "project_created"), _ev("a", "room_built"),
        _ev("a", "chat_sent"), _ev("a", "chat_sent"), _ev("a", "render_done"),
        # session B: viewed + created, then dropped
        _ev("b", "home_viewed"), _ev("b", "project_created"),
        # session C: only viewed
        _ev("c", "home_viewed"),
        # session D: a stranger opening a share link (top-of-funnel has no home_viewed)
        _ev("d", "share_opened"),
    ])
    db.commit()

    s = funnel_summary(db)
    steps = {x["name"]: x for x in s["steps"]}

    assert steps["home_viewed"]["sessions"] == 3           # a, b, c
    assert steps["project_created"]["sessions"] == 2        # a, b
    assert steps["chat_sent"]["sessions"] == 1             # a only, and only ONCE despite 2 events
    assert steps["render_done"]["sessions"] == 1
    assert steps["share_created"]["sessions"] == 0
    assert steps["share_opened"]["sessions"] == 1          # d

    assert steps["home_viewed"]["pct_of_top"] == 100.0
    assert steps["project_created"]["pct_of_top"] == round(100 * 2 / 3, 1)
    assert s["total_sessions"] == 4                          # a, b, c, d
    assert s["total_events"] == 10


def test_empty_log_is_safe(db):
    s = funnel_summary(db)
    assert s["total_sessions"] == 0
    assert s["steps"][0]["pct_of_top"] is None  # no divide-by-zero
