"""Wright API — a stateless compiler service.

Stage 1 (Resolver) at /api/chat, Stage 4 (Render) at /api/render, plus catalog data.
The Scene (Stage 3) lives in the frontend; this service holds no scene state.
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import ALLOWED_ORIGINS, APP_ENV
import job_handlers  # noqa: F401 — registers the job handlers on import
from routes import assets, catalog, chat, events, jobs, projects, refs, render, share, sourcing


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
    # Explicit surface, not "*", per §04 hygiene — only the verbs and headers the app actually
    # uses. Authorization carries the Supabase bearer; X-Dev-User is the dev/test identity seam.
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Dev-User"],
)

app.include_router(assets.router)
app.include_router(catalog.router)
app.include_router(chat.router)
app.include_router(events.router)
app.include_router(jobs.router)
app.include_router(projects.router)
app.include_router(refs.router)
app.include_router(render.router)
app.include_router(share.router)
app.include_router(sourcing.router)


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}
