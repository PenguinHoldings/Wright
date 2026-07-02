"""POST /api/source — makes the scene shoppable. Given a selected item or surface, returns
real buyable products as `{exact, similar}`. Stateless; the frontend caches results."""
from fastapi import APIRouter
from pydantic import BaseModel

from services.sourcing import ProductMatch, source

router = APIRouter(prefix="/api")


class SourceRequest(BaseModel):
    kind: str                       # "item" | "material"
    assetKey: str | None = None     # for items
    query: str | None = None        # for materials (the finish name)
    name: str | None = None         # item display name, sharpens the similar search
    description: str | None = None   # item description, sharpens the similar search


@router.post("/source")
def source_endpoint(req: SourceRequest) -> dict[str, list[ProductMatch]]:
    return source(
        "item" if req.kind == "item" else "material",
        asset_key=req.assetKey,
        query=req.query,
        asset_name=req.name,
        asset_description=req.description,
    )
