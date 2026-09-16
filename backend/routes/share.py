"""Share links (Stage E) — the public, read-only render page that drives the funnel.

Create is owner-authed; read is PUBLIC (no auth) by an unguessable, finite-lived token. The
public response model exposes only the render + room label — the owner id, project, references
and bill never cross this boundary. Revocable.
"""
import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

import models
from auth import get_current_user
from config import SHARE_LINK_TTL_SECONDS
from db import get_session
from routes.events import record_event

router = APIRouter(prefix="/api/share")


class ShareIn(BaseModel):
    image_url: str
    title: str = "A room in Wright"
    subtitle: str | None = None
    project_id: str | None = None


class ShareCreated(BaseModel):
    token: str
    path: str  # e.g. "/s/abc123" — the frontend renders the public view at this path
    expires_at: datetime


class SharePublic(BaseModel):
    """The ONLY fields a stranger sees. No owner, no project, no bill."""
    title: str
    subtitle: str | None
    image_url: str
    created_at: datetime


@router.post("", response_model=ShareCreated, status_code=201)
def create_share(
    body: ShareIn,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> ShareCreated:
    # A share is allowed to point only at a project owned by the issuer.  Without this check a
    # caller who learns another project id could create a link whose owner/project relationship
    # is inconsistent, even though the public response currently omits those fields.
    if body.project_id is not None:
        project = db.get(models.Project, body.project_id)
        if project is None or project.user_id != user.id:
            raise HTTPException(status_code=404, detail="project not found")

    token = secrets.token_urlsafe(12)  # unguessable, not sequential
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=SHARE_LINK_TTL_SECONDS)
    db.add(
        models.ShareLink(
            token=token,
            user_id=user.id,
            project_id=body.project_id,
            image_url=body.image_url,
            title=body.title,
            subtitle=body.subtitle,
            expires_at=expires_at,
        )
    )
    db.commit()
    return ShareCreated(token=token, path=f"/s/{token}", expires_at=expires_at)


@router.get("/{token}", response_model=SharePublic)
def get_share(token: str, db: Session = Depends(get_session)) -> models.ShareLink:
    """PUBLIC — no auth. response_model filters to SharePublic, so nothing private leaks."""
    link = db.scalar(select(models.ShareLink).where(models.ShareLink.token == token))
    if link is None or link.revoked or _expired(link.expires_at):
        raise HTTPException(status_code=404, detail="not found")
    # Top-of-funnel signal, captured server-side because a share viewer's client can't be
    # trusted to report it (Stage E). Do not put the bearer token into analytics: a truncated
    # digest keeps one share's funnel events joined without turning the event table into a
    # token inventory.
    session_id = hashlib.sha256(token.encode("utf-8")).hexdigest()[:64]
    record_event(db, "share_opened", session_id=session_id, user_id=link.user_id)
    return link


@router.delete("/{token}", status_code=204)
def revoke_share(
    token: str,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> None:
    link = db.scalar(select(models.ShareLink).where(models.ShareLink.token == token))
    if link is None or link.user_id != user.id:
        raise HTTPException(status_code=404, detail="not found")
    link.revoked = True
    db.commit()


def _expired(expires_at: datetime) -> bool:
    """Compare consistently across Postgres (aware) and SQLite (often naive) datetimes."""
    current = expires_at.replace(tzinfo=timezone.utc) if expires_at.tzinfo is None else expires_at
    return current <= datetime.now(timezone.utc)
