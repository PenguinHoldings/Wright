"""Wright API — a stateless compiler service.

Stage 1 (Resolver) at /api/chat, Stage 4 (Render) at /api/render, plus catalog data.
The Scene (Stage 3) lives in the frontend; this service holds no scene state.
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import ALLOWED_ORIGINS, APP_ENV
import os
import job_handlers  # noqa: F401 — registers the job handlers on import
from routes import account, catalog, designer, events, jobs, leads, models, orders, projects, refs, render, reviews, share, sourcing, taste, uploads


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Dev/test convenience: create any missing tables so local work needs no migration step.
    # Production leaves the schema to Alembic (`alembic upgrade head`) and skips this.
    if APP_ENV != "production":
        from db import init_db

        init_db()

    # Announce the settings that actually shape model behaviour. They live in env vars, so
    # "is reasoning on?" was unanswerable from outside the process: with several uvicorns
    # running there was no way to tell which one was serving or how it had been started, and
    # the honest answer was a guess. (This has to live in the lifespan — FastAPI ignores
    # @app.on_event once a lifespan is passed, so a startup hook there is dead code.)
    import logging

    from designer import llm as _designer

    logging.getLogger("uvicorn.error").warning(
        "designer config | llm=%s model=%s quotas=%s",
        "openrouter" if _designer.has_key() else "fake (no OPENROUTER_API_KEY)",
        os.environ.get("DESIGNER_MODEL") or os.environ.get("OPENROUTER_MODEL") or _designer.DEFAULT_MODEL,
        "off" if os.environ.get("QUOTAS_ENABLED", "1") == "0" else "on",
    )
    yield


app = FastAPI(title="Wright API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    # Explicit surface, not "*", per §04 hygiene — only the verbs and headers the app actually
    # uses. Authorization carries the Supabase bearer; X-Dev-User is the dev/test identity seam.
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Dev-User", "X-Wright-Anon"],
)

app.include_router(account.router)
app.include_router(catalog.router)
app.include_router(designer.router)
app.include_router(events.router)
app.include_router(jobs.router)
app.include_router(projects.router)
app.include_router(refs.router)
app.include_router(render.router)
app.include_router(share.router)
app.include_router(sourcing.router)
app.include_router(taste.router)
app.include_router(reviews.router)
app.include_router(orders.router)
app.include_router(leads.router)
app.include_router(uploads.router)
app.include_router(models.router)


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}
