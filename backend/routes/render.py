"""POST /api/render — projects the live scene to a photoreal image. The frontend sends a
faithful description serialized from the current scene state (not a hardcoded string), and,
when the viewport is live, a capture of the exact frame the user is looking at.

The capture is what makes the render honest: with it the model re-lights the apartment that
was actually specified; without it, it draws a plausible different apartment. So the image
path is preferred whenever a capture arrives, and the text path is only the fallback."""
import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

import models
from auth import get_current_user
from config import get_profile
from db import get_session
from render.fal import render_from_viewport, render_scene
from services.quota import enforce_quota
from services.usage import record_usage

log = logging.getLogger("wright.render")

router = APIRouter(prefix="/api")


class RenderRequest(BaseModel):
    description: str
    profile_id: str = "japandi"
    view_hint: str | None = None
    # W5 contract. Optional so the text-only path keeps working unchanged.
    viewport_image_url: str | None = None
    reference_urls: list[str] = []


@router.post("/render")
def render(
    req: RenderRequest,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> dict:
    # Same gate and same daily count as /api/jobs/render, which is the path the app uses.
    enforce_quota(db, user.id, "render")
    profile = get_profile(req.profile_id)
    try:
        if req.viewport_image_url:
            image_url = render_from_viewport(
                req.description,
                req.viewport_image_url,
                profile,
                req.reference_urls,
                req.view_hint,
            )
            mode = "viewport"
        else:
            image_url = render_scene(req.description, profile, req.view_hint)
            mode = "text"
    except Exception as exc:  # fal is the only failure mode worth surfacing here
        log.warning("render failed: %s", exc)
        raise HTTPException(502, "render failed") from exc
    record_usage(db, user.id, "render", meta={"mode": mode, "path": "sync"})
    return {"image_url": image_url, "profile_id": req.profile_id, "mode": mode}
