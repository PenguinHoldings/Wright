"""POST /api/render — projects the live scene to a photoreal image. The frontend sends a
faithful description serialized from the current scene state (not a hardcoded string)."""
from fastapi import APIRouter
from pydantic import BaseModel

from config import get_profile
from render.fal import render_scene

router = APIRouter(prefix="/api")


class RenderRequest(BaseModel):
    description: str
    profile_id: str = "japandi"
    view_hint: str | None = None


@router.post("/render")
def render(req: RenderRequest) -> dict:
    profile = get_profile(req.profile_id)
    image_url = render_scene(req.description, profile, req.view_hint)
    return {"image_url": image_url, "profile_id": req.profile_id}
