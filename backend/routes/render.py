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
from auth import get_actor
from db import get_session
from services.quota import enforce_global, enforce_quota
from services.usage import record_usage

from config import get_profile
from render.fal import render_from_viewport, render_scene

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
def render(req: RenderRequest, db: Session = Depends(get_session), user: models.User = Depends(get_actor)) -> dict:
    # A paid model call: metered like the render jobs (per visitor, and for the whole service).
    enforce_quota(db, user.id, "render")
    enforce_global(db, "render")
    record_usage(db, user.id, "render")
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
    return {"image_url": image_url, "profile_id": req.profile_id, "mode": mode}
