"""Funnel read side (Stage E). The instrumentation writes analytics_events; this turns them into
the one thing they exist for — "where do people drop." Pure aggregation over the event log, no
new storage. Kept server-side and unexposed for now (no public analytics endpoint); a dev CLI
(`scripts/funnel.py`) or a future admin view calls `funnel_summary`.
"""
from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

import models

# The consumer funnel, in order. Each step's count is distinct SESSIONS that fired it — so a
# refresh or a burst of chats doesn't inflate a step past the visitors who reached it.
# Wright v2 journey (renders and agent turns are tracked as side events, not funnel steps).
FUNNEL_STEPS = [
    "home_viewed",
    "unit_chosen",
    "look_chosen",
    "design_built",
    "option_swapped",
    "book_opened",
    "share_created",
    "share_opened",
]


def funnel_summary(db: Session) -> dict:
    """Distinct-session count per funnel step + step-to-step conversion vs the top of the funnel.
    Returns {steps: [{name, sessions, pct_of_top}], total_sessions, total_events}."""
    rows = db.execute(
        select(models.AnalyticsEvent.name, func.count(func.distinct(models.AnalyticsEvent.session_id)))
        .group_by(models.AnalyticsEvent.name)
    ).all()
    by_name = {name: n for name, n in rows}

    total_sessions = db.scalar(
        select(func.count(func.distinct(models.AnalyticsEvent.session_id)))
    ) or 0
    total_events = db.scalar(select(func.count()).select_from(models.AnalyticsEvent)) or 0

    top = by_name.get(FUNNEL_STEPS[0], 0)
    steps = [
        {
            "name": step,
            "sessions": by_name.get(step, 0),
            "pct_of_top": round(100 * by_name.get(step, 0) / top, 1) if top else None,
        }
        for step in FUNNEL_STEPS
    ]
    return {"steps": steps, "total_sessions": total_sessions, "total_events": total_events}
