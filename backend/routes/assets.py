"""POST /api/assets/generate — on-demand catalog-product → 3D asset (SAM 3D via FAL).

The product-accurate-3D path: reconstruct a real product's geometry from its photo so a placed
piece looks like the actual product. Generation is cached by asset key, so repeat requests for
the same product are free. (Not on the critical path today — placement uses the curated asset
catalog; this is the intended way to grow that catalog with product-accurate models.)
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

import models
from auth import get_current_user
from db import get_session
from services.asset_gen import SAM3D_COST_USD, generate_asset
from services.quota import enforce_quota
from services.usage import record_usage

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
def generate(
    req: GenerateRequest,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> dict:
    enforce_quota(db, user.id, "sam3d")
    try:
        result = generate_asset(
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
    record_usage(db, user.id, "sam3d", cost_usd=SAM3D_COST_USD)
    return result


@router.get("/generate/cost")
def cost() -> dict:
    """The per-generation price (USD) — the UI's cost disclaimer reads this."""
    return {"cost_usd": SAM3D_COST_USD, "provider": "FAL · Meta SAM 3D Objects"}
