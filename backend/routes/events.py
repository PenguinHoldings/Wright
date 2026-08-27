"""Analytics API (Stage E) — first-party funnel instrumentation.

The dossier's Stage E deliverable: "where do people drop, what do they render, do they come
back." One endpoint takes a small batch of product events from the client (auth optional — a
stranger opening a share link is the top of the funnel) and appends them to `analytics_events`.

First-party by design: no third-party tracker, no cookies, no PII beyond an optional user_id.
The client sends a random session_id (localStorage) that stitches a visitor's steps together.
Deliberately permissive on failure — analytics must never break the app — but hard-capped on
batch size and field lengths so it can't be turned into a write-amplification vector.
"""
from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

import models
from auth import get_optional_user
from db import get_session

router = APIRouter(prefix="/api/events")
log = logging.getLogger("wright.events")

MAX_BATCH = 25          # events per request
MAX_NAME = 64
MAX_PROPS_KEYS = 20


class Event(BaseModel):
    name: str = Field(min_length=1, max_length=MAX_NAME)
    props: dict = Field(default_factory=dict)


class EventBatch(BaseModel):
    session_id: str = Field(min_length=1, max_length=64)
    events: list[Event] = Field(default_factory=list)


def _clean_props(props: dict) -> dict:
    """Keep props small and boring: first N keys, scalar values only, string values truncated.
    Blocks a client (or a spoofer) from stuffing large blobs into the table."""
    out: dict = {}
    for k, v in list(props.items())[:MAX_PROPS_KEYS]:
        if isinstance(v, (str, int, float, bool)) or v is None:
            out[str(k)[:40]] = v[:200] if isinstance(v, str) else v
    return out


@router.post("")
def ingest(
    batch: EventBatch,
    db: Session = Depends(get_session),
    user: models.User | None = Depends(get_optional_user),
) -> Response:
    """Append a batch of funnel events. 204, always — a bad row is dropped, never surfaced, so
    instrumentation can never break a user flow."""
    rows = [
        models.AnalyticsEvent(
            user_id=user.id if user else None,
            session_id=batch.session_id,
            name=e.name[:MAX_NAME],
            props=_clean_props(e.props),
        )
        for e in batch.events[:MAX_BATCH]
    ]
    if rows:
        try:
            db.add_all(rows)
            db.commit()
        except Exception as exc:  # noqa: BLE001 — never let analytics 500 a client
            db.rollback()
            log.warning("events ingest failed: %s", exc)
    return Response(status_code=204)


def record_event(db: Session, name: str, *, session_id: str, user_id: str | None = None, props: dict | None = None) -> None:
    """Server-side event recording — for signals best captured on the backend (e.g. a public
    share-link open, which a client can't be trusted to report). Best-effort, never raises."""
    try:
        db.add(models.AnalyticsEvent(
            user_id=user_id, session_id=session_id[:64], name=name[:MAX_NAME],
            props=_clean_props(props or {}),
        ))
        db.commit()
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        log.warning("record_event(%s) failed: %s", name, exc)
