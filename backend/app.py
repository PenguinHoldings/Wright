"""Wright API — a stateless compiler service.

Stage 1 (Resolver) at /api/chat, Stage 4 (Render) at /api/render, plus catalog data.
The Scene (Stage 3) lives in the frontend; this service holds no scene state.
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import ALLOWED_ORIGINS, APP_ENV
from routes import assets, catalog, chat, projects, refs, render, sourcing


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Dev/test convenience: create any missing tables so local work needs no migration step.
    # Production leaves the schema to Alembic (`alembic upgrade head`) and skips this.
    if APP_ENV != "production":
        from db import init_db

        init_db()
    yield


app = FastAPI(title="Wright API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(assets.router)
app.include_router(catalog.router)
app.include_router(chat.router)
app.include_router(projects.router)
app.include_router(refs.router)
app.include_router(render.router)
app.include_router(sourcing.router)


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}
