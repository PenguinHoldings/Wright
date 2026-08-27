"""Share links (Stage E) — the public, read-only render page that drives the funnel.

Create is owner-authed; read is PUBLIC (no auth) by unguessable token. The public response
model exposes only the render + room label — the owner id, project, references and bill never
cross this boundary. Revocable.
"""
import secrets
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

import models
from auth import get_current_user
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
    token = secrets.token_urlsafe(12)  # unguessable, not sequential
    db.add(
        models.ShareLink(
            token=token,
            user_id=user.id,
            project_id=body.project_id,
            image_url=body.image_url,
            title=body.title,
            subtitle=body.subtitle,
        )
    )
    db.commit()
    return ShareCreated(token=token, path=f"/s/{token}")


@router.get("/{token}", response_model=SharePublic)
def get_share(token: str, db: Session = Depends(get_session)) -> models.ShareLink:
    """PUBLIC — no auth. response_model filters to SharePublic, so nothing private leaks."""
    link = db.scalar(select(models.ShareLink).where(models.ShareLink.token == token))
    if link is None or link.revoked:
        raise HTTPException(status_code=404, detail="not found")
    # Top-of-funnel signal, captured server-side because a share viewer's client can't be
    # trusted to report it (Stage E). session_id = the token: one share, one funnel thread.
    record_event(db, "share_opened", session_id=token, user_id=link.user_id, props={"token": token})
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
