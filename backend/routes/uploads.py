"""GET /api/uploads/{path} — serves the local development upload store. Disabled in production,
where uploads live on R2."""
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from config import APP_ENV
from storage import LOCAL_UPLOADS

router = APIRouter(prefix="/api/uploads")


@router.get("/{path:path}")
def serve(path: str) -> FileResponse:
    if APP_ENV == "production":
        raise HTTPException(404)
    target = (LOCAL_UPLOADS / path).resolve()
    if LOCAL_UPLOADS.resolve() not in target.parents or not target.is_file():
        raise HTTPException(404)
    return FileResponse(target, headers={"Cache-Control": "public, max-age=86400"})
