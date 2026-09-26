"""Jobs API (Stage B) — the async path for slow/paid work.

`POST /api/jobs/render` enqueues a render and returns a job immediately (202); the client
polls `GET /api/jobs/{id}` for status + result. Ownership is enforced on read (404 on a
foreign id). An optional `idempotency_key` dedups retries so an identical request is never
run — or billed — twice. The old synchronous `/api/render` stays for now; the frontend
migrates to this path in the persistence step.
"""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

import models
from auth import get_current_user
from db import get_session
from jobs import enqueue
from services.quota import enforce_global, enforce_quota

router = APIRouter(prefix="/api/jobs")


class RenderJobIn(BaseModel):
    description: str = Field(max_length=4000)
    profile_id: str = "japandi"
    # Wright v2: the look's own render style (from data/looks.json) replaces legacy profiles.
    look_id: str | None = None
    render_style: str | None = Field(default=None, max_length=600)
    view_hint: str | None = None
    viewport_image_url: str | None = None
    reference_urls: list[str] = Field(default_factory=list)
    idempotency_key: str | None = None


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    kind: str
    status: str
    result: dict | None
    error: str | None
    created_at: datetime
    updated_at: datetime


@router.post("/render", response_model=JobOut, status_code=202)
def create_render_job(
    body: RenderJobIn,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> models.Job:
    if body.idempotency_key:
        existing = db.scalar(
            select(models.Job).where(
                models.Job.user_id == user.id,
                models.Job.idempotency_key == body.idempotency_key,
            )
        )
        if existing is not None:
            return existing  # dedup: same request -> same job, no re-run, no double-bill

    enforce_quota(db, user.id, "render")
    enforce_global(db, "render")
    job = models.Job(
        user_id=user.id,
        kind="render",
        status="queued",
        params={
            "description": body.description,
            "profile_id": body.profile_id,
            "look_id": body.look_id,
            "render_style": body.render_style,
            "view_hint": body.view_hint,
            "viewport_image_url": body.viewport_image_url,
            "reference_urls": body.reference_urls,
        },
        idempotency_key=body.idempotency_key,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    enqueue(job.id)
    db.refresh(job)  # reflect any progress if the worker ran inline
    return job


@router.get("/{job_id}", response_model=JobOut)
def get_job(
    job_id: str,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> models.Job:
    job = db.get(models.Job, job_id)
    if job is None or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="job not found")
    return job
