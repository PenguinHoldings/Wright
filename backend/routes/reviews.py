"""Senior designer sign-off (docs/archive/designer-agent.md §Review).

POST /api/reviews                 — submit a designed room (the agent's version) for review
GET  /api/reviews?status=pending  — the review queue (reviewers only)
GET  /api/reviews/{id}            — one version, with its markups and verdict (reviewers only)
POST /api/reviews/{id}/verdict    — approve, or ask for changes with markups (reviewers only)

Reviewers are the emails in REVIEWER_EMAILS (anyone in development). A verdict is final for that
version; the agent revises by submitting a new version with `parent_id`.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

import config
import models
from auth import get_current_user
from db import get_session

router = APIRouter(prefix="/api/reviews")


def require_reviewer(user: models.User = Depends(get_current_user)) -> models.User:
    if config.APP_ENV != "production":
        return user
    allowed = {e.lower() for e in config.REVIEWER_EMAILS}
    if user.email.lower() not in allowed:
        raise HTTPException(status_code=403, detail="reviewers only")
    return user


class Markup(BaseModel):
    note: str = Field(min_length=1, max_length=500)
    piece: str | None = Field(default=None, max_length=64)
    view: str = Field(default="plan", pattern="^(plan|camera|general)$")
    x: float | None = Field(default=None, ge=0, le=1)
    y: float | None = Field(default=None, ge=0, le=1)


class ReviewIn(BaseModel):
    title: str = Field(max_length=200)
    brief: str = Field(default="", max_length=4000)
    room_id: str = Field(max_length=64)
    kit_id: str | None = Field(default=None, max_length=64)
    design: dict
    agent_note: str = Field(default="", max_length=2000)
    parent_id: str | None = Field(default=None, max_length=32)


class VerdictIn(BaseModel):
    status: str = Field(pattern="^(approved|changes)$")
    markups: list[Markup] = Field(default_factory=list, max_length=40)
    note: str = Field(default="", max_length=2000)
    reviewer: str | None = Field(default=None, max_length=200)


def _out(r: models.DesignReview, full: bool = True) -> dict:
    base = {
        "id": r.id, "parent_id": r.parent_id, "version": r.version, "title": r.title, "room_id": r.room_id, "kit_id": r.kit_id,
        "status": r.status, "created_at": r.created_at.isoformat(), "reviewed_at": r.reviewed_at.isoformat() if r.reviewed_at else None,
        "reviewer": r.reviewer, "markups": r.markups or [], "verdict_note": r.verdict_note,
    }
    if full:
        base |= {"brief": r.brief, "design": r.design, "agent_note": r.agent_note}
    return base


@router.post("")
def submit(body: ReviewIn, user: models.User = Depends(get_current_user), db: Session = Depends(get_session)):
    if len(str(body.design)) > 200_000:
        raise HTTPException(status_code=413, detail="design too large")
    version = 1
    if body.parent_id:
        parent = db.get(models.DesignReview, body.parent_id)
        if not parent:
            raise HTTPException(status_code=404, detail="parent review not found")
        version = parent.version + 1
    r = models.DesignReview(
        user_id=user.id, parent_id=body.parent_id, version=version, title=body.title, brief=body.brief, room_id=body.room_id,
        kit_id=body.kit_id, design=body.design, agent_note=body.agent_note, status="pending", markups=[], verdict_note="",
    )
    db.add(r)
    db.commit()
    return _out(r)


@router.get("")
def queue(status: str | None = Query(default=None, pattern="^(pending|approved|changes)$"), _: models.User = Depends(require_reviewer), db: Session = Depends(get_session)):
    q = select(models.DesignReview).order_by(models.DesignReview.created_at.desc()).limit(100)
    if status:
        q = q.where(models.DesignReview.status == status)
    return {"reviews": [_out(r, full=False) for r in db.scalars(q)]}


@router.get("/{review_id}")
def one(review_id: str, _: models.User = Depends(require_reviewer), db: Session = Depends(get_session)):
    r = db.get(models.DesignReview, review_id)
    if not r:
        raise HTTPException(status_code=404, detail="not found")
    return _out(r)


@router.post("/{review_id}/verdict")
def verdict(review_id: str, body: VerdictIn, user: models.User = Depends(require_reviewer), db: Session = Depends(get_session)):
    r = db.get(models.DesignReview, review_id)
    if not r:
        raise HTTPException(status_code=404, detail="not found")
    if r.status != "pending":
        raise HTTPException(status_code=409, detail=f"already {r.status}")
    if body.status == "changes" and not body.markups and not body.note.strip():
        raise HTTPException(status_code=422, detail="say what to change")
    r.status = body.status
    r.markups = [m.model_dump() for m in body.markups]
    r.verdict_note = body.note
    r.reviewer = body.reviewer or user.name or user.email
    r.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    return _out(r)
