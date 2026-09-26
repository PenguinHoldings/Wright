"""Persistence layer (Stage B). SQLAlchemy 2.0, synchronous.

The live scene IR still lives in the frontend during a session; this stores the *durable*
record — accounts, projects, versioned scene snapshots, usage events. Local dev and the test
suite run on SQLite (zero setup, from the default DATABASE_URL); production points
DATABASE_URL at Supabase Postgres. Nothing else in the app changes between the two.
"""
from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from config import APP_ENV, DATABASE_URL


def _normalize(url: str) -> str:
    """Managed Postgres providers hand out `postgres://` or bare `postgresql://`. Pin the driver
    we ship (psycopg2-binary): SQLAlchemy 2.1 made psycopg v3 the default for a bare
    `postgresql://`, which would fail on first query with "No module named 'psycopg'"."""
    for scheme in ("postgres://", "postgresql://"):
        if url.startswith(scheme):
            return "postgresql+psycopg2://" + url[len(scheme) :]
    return url


_url = _normalize(DATABASE_URL)
_is_sqlite = _url.startswith("sqlite")
# SQLite needs check_same_thread=False under FastAPI's threadpool; Postgres wants pre-ping to
# survive a pooler dropping idle connections (Supabase).
_connect_args = {"check_same_thread": False} if _is_sqlite else {}
engine = create_engine(_url, connect_args=_connect_args, pool_pre_ping=True, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_session() -> Iterator[Session]:
    """FastAPI dependency — one session per request, always closed."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Dev/test bootstrap only: create any missing tables directly from the models, so local
    work needs no migration step. Production leaves the schema to Alembic (`alembic upgrade
    head`) and never calls this — see the APP_ENV gate in app.py's lifespan."""
    import models  # noqa: F401 — registers the mapped classes on Base.metadata

    Base.metadata.create_all(engine)
