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
from routes import account, assets, catalog, chat, events, jobs, projects, refs, render, share, sourcing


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

    _reasoning = os.environ.get("OPENROUTER_REASONING", "0").strip().lower() in ("1", "true", "yes", "on")
    from resolver import tools as _tools

    logging.getLogger("uvicorn.error").warning(
        "resolver config | reasoning=%s effort=%s temperature=%s max_tokens=%s | tools=%d "
        "schemes=%s coords_only=%s quotas=%s",
        "ON" if _reasoning else "off",
        os.environ.get("OPENROUTER_REASONING_EFFORT", "medium") if _reasoning else "-",
        os.environ.get("OPENROUTER_TEMPERATURE", "0.1"),
        os.environ.get("OPENROUTER_MAX_TOKENS", "16384"),
        len(_tools.get_tool_schemas("openai")),
        "off" if _tools.NO_SCHEMES else "ON",
        os.environ.get("WRIGHT_COORDS_ONLY", "0"),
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
    allow_headers=["Content-Type", "Authorization", "X-Dev-User"],
)

app.include_router(assets.router)
app.include_router(account.router)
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
