"""Floor plan import (W9) — the semantic read of a developer marketing plan.

POST /api/floorplan/import — { image_url } → PlanRead: rooms with printed dimensions and
image-space boxes, plus door/window boxes. This is Stage B of the import pipeline: the
VLM does ONLY what it is reliable at (labels, dimension OCR, boxes); every coordinate
that reaches the Scene IR is recomputed deterministically on the frontend (scale solve,
Manhattan snap, wall derivation in scene/from-plan.ts). Called once per import.
"""
from __future__ import annotations

import json
import logging
import re

import fal_client
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/floorplan")
log = logging.getLogger("wright.floorplan")

# ⚠️ gemini-2.5-pro is BROKEN on fal's (deprecated) any-llm/vision router — it silently
# falls back to a model that ignores the image (verified 2026-07-13). Flash routes
# correctly. If flash + the structured prompt isn't enough, the escalation is calling
# the Gemini API directly (GEMINI_API_KEY) for this route only — fal has no current
# VLM-understanding endpoint.
PLAN_MODEL = "google/gemini-2.5-flash"


class PlanRoom(BaseModel):
    name: str
    #: living | kitchen | bedroom | bathroom | hallway | terrace | utility
    category: str = "living"
    #: Printed dimensions as labeled on the plan (metres), when legible.
    stated_width_m: float | None = None
    stated_depth_m: float | None = None
    #: [ymin, xmin, ymax, xmax] in 0-1000 normalized image coordinates.
    box_2d: list[float] = Field(min_length=4, max_length=4)


class PlanOpening(BaseModel):
    box_2d: list[float] = Field(min_length=4, max_length=4)


class PlanRead(BaseModel):
    rooms: list[PlanRoom]
    doors: list[PlanOpening] = Field(default_factory=list)
    windows: list[PlanOpening] = Field(default_factory=list)
    total_area_m2: float | None = None


class ImportRequest(BaseModel):
    image_url: str


_SYSTEM = (
    "You read residential floor plans from real-estate marketing images with high precision.\n"
    "\n"
    "FIRST, silently enumerate every printed space label on the plan — bedrooms, reception, "
    "kitchen, bathrooms, AND circulation/secondary spaces: corridor, hallway, lobby, entrance, "
    "foyer, laundry, dressing, storage, terrace, balcony. Marketing plans label every space; "
    "your output must contain every one of those labels. Missing a corridor or terrace is an error.\n"
    "\n"
    "THEN reply with ONLY a JSON object — no markdown fences, no commentary — with exactly these keys:\n"
    '  "rooms": array. Each entry: {\n'
    '     "name": the printed room label exactly as written (e.g. "Master Bedroom", "Corridor"),\n'
    '     "category": one of "living","kitchen","bedroom","bathroom","hallway","terrace","utility",\n'
    '     "stated_width_m": first number of the printed dimension label (3.75 from "3.75 X 3.60"), null if none,\n'
    '     "stated_depth_m": second number of the printed dimension label, null if none,\n'
    '     "box_2d": [ymin, xmin, ymax, xmax] of the room\'s FLOOR AREA in 0-1000 normalized image '
    "coordinates. The box must hug the room's wall boundaries tightly — align each box edge with "
    "the wall lines around the floor area, NOT with the text label or the furniture }\n"
    '  "doors": array of { "box_2d": [...] } — one per door swing-arc symbol\n'
    '  "windows": array of { "box_2d": [...] } — one per window symbol (thin parallel lines in an exterior wall)\n'
    '  "total_area_m2": the total/BUA area if printed anywhere, else null\n'
    "\n"
    "NON-RECTANGULAR ROOMS: if a room is L-shaped or irregular, output SEVERAL entries with the "
    "SAME name — one per rectangular part that tiles its floor area. Put the printed dimensions "
    "on the first part only (null on the others). A reception that wraps around a kitchen is "
    "typically two overlapping-free rectangles.\n"
    "\n"
    "Rules: labels may be Arabic or English — return the printed text as-is. Exclude gardens, "
    "landscape/planting, driveways, furniture, and the plan legend. Dimension labels are metres."
)


def _read_once(image_url: str) -> PlanRead:
    result = fal_client.subscribe(
        "fal-ai/any-llm/vision",
        arguments={
            "model": PLAN_MODEL,
            "system_prompt": _SYSTEM,
            "prompt": "Read this floor plan.",
            "image_url": image_url,
        },
    )
    raw = (result.get("output") or "").strip()
    raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw)
    return PlanRead(**json.loads(raw))


@router.post("/import")
def import_plan(req: ImportRequest) -> PlanRead:
    """One semantic read per import; one retry on parse failure; 502 on give-up."""
    last_exc: Exception | None = None
    for _ in range(2):
        try:
            read = _read_once(req.image_url)
            if not read.rooms:
                raise ValueError("no rooms found")
            return read
        except Exception as exc:  # noqa: BLE001 — model output is untrusted; retry once
            last_exc = exc
    log.warning("floorplan import failed for %r: %s", req.image_url, last_exc)
    raise HTTPException(502, "could not read that floor plan")
