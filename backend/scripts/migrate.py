"""Bring the database to the latest schema at container start.

`alembic upgrade head` on its own assumes a database without an `alembic_version` table is
empty. Wright's Supabase database predates Alembic tracking: its tables exist but were never
stamped, so a plain upgrade fails with "relation users already exists". For such a database
this works out which migrations its schema already reflects (each step leaves a clear mark),
stamps that revision, then upgrades the rest. Fresh and already-tracked databases take the
normal path.

    python -m scripts.migrate
"""
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from db import engine

BACKEND = Path(__file__).resolve().parent.parent

# The linear chain, oldest first, with the schema mark each revision leaves behind.
CHAIN: list[tuple[str, str]] = [
    ("24bb62019f81", "table:users"),
    ("262efec4f21e", "table:jobs"),
    ("8e5f361dad91", "table:share_links"),
    ("a1c2e3f40db7", "table:analytics_events"),
    ("c7f3a6d1e20b", "column:share_links.expires_at"),
    ("d4b8e1f27a90", "table:design_reviews"),
    ("e6a1c9b3f412", "table:order_requests"),
    ("f3b7d2c91a05", "column:share_links.design"),
    ("a8c4e6f0b2d9", "table:leads"),
]


def _has(insp, mark: str) -> bool:
    kind, _, name = mark.partition(":")
    if kind == "table":
        return insp.has_table(name)
    table, _, column = name.partition(".")
    return insp.has_table(table) and column in {c["name"] for c in insp.get_columns(table)}


def untracked_revision() -> str | None:
    """For a database with tables but no alembic_version: the newest revision whose whole
    prefix of the chain is present. None when the database is fresh or already tracked."""
    insp = inspect(engine)
    if insp.has_table("alembic_version") or not insp.has_table("users"):
        return None
    reached = None
    for revision, mark in CHAIN:
        if not _has(insp, mark):
            break
        reached = revision
    return reached


def main() -> None:
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "migrations"))
    legacy = untracked_revision()
    if legacy:
        print(f"migrate: untracked database already at {legacy}; stamping it")
        command.stamp(cfg, legacy)
    command.upgrade(cfg, "head")


if __name__ == "__main__":
    main()
