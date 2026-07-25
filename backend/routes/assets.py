"""POST /api/assets/generate — on-demand catalog-product → 3D asset (SAM 3D via FAL).

Called by the Catalog tab's "Add to room" button and by the Resolver's add_to_room tool.
Generation is cached by asset key, so repeat requests for the same product are free.
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from services.asset_gen import SAM3D_COST_USD, generate_asset

router = APIRouter(prefix="/api/assets")


class Dimensions(BaseModel):
    width: float
    depth: float
    height: float


class GenerateRequest(BaseModel):
    image_url: str
    name: str
    category: str = ""
    dimensions: Dimensions | None = None
    prompt: str | None = None


@router.post("/generate")
def generate(req: GenerateRequest) -> dict:
    try:
        return generate_asset(
            image_url=req.image_url,
            name=req.name,
            category=req.category,
            dimensions=req.dimensions.model_dump() if req.dimensions else None,
            prompt=req.prompt,
        )
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:  # FAL/network failures → a readable message, not a 500 trace
        raise HTTPException(status_code=502, detail=f"asset generation failed: {e}")


@router.get("/generate/cost")
def cost() -> dict:
    """The per-generation price (USD) — the UI's cost disclaimer reads this."""
    return {"cost_usd": SAM3D_COST_USD, "provider": "FAL · Meta SAM 3D Objects"}
