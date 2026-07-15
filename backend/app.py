"""Wright API — a stateless compiler service.

Stage 1 (Resolver) at /api/chat, Stage 4 (Render) at /api/render, plus catalog data.
The Scene (Stage 3) lives in the frontend; this service holds no scene state.
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import ALLOWED_ORIGINS
from routes import catalog, chat, floorplan, refs, render, sourcing

app = FastAPI(title="Wright API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(catalog.router)
app.include_router(chat.router)
app.include_router(floorplan.router)
app.include_router(refs.router)
app.include_router(render.router)
app.include_router(sourcing.router)


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}
