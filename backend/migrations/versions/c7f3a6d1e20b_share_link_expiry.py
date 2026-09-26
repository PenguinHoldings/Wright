"""add immutable share-link expiry

Revision ID: c7f3a6d1e20b
Revises: a1c2e3f40db7
Create Date: 2026-09-15

Existing links receive the same seven-day TTL used for newly issued links.  The value is
materialized in the row so later configuration changes do not alter an already-issued link.
"""
from datetime import datetime, timedelta, timezone
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c7f3a6d1e20b"
down_revision: Union[str, None] = "a1c2e3f40db7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Deliberately duplicated as a migration constant: migrations must be deterministic and must
# not change meaning when the running service's SHARE_LINK_TTL_SECONDS changes later.
DEFAULT_TTL_SECONDS = 7 * 24 * 60 * 60


def _utc(value: datetime) -> datetime:
    """SQLite returns naive datetimes even when the model declares timezone=True."""
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def upgrade() -> None:
    # Add nullable first so existing rows can be backfilled on both Postgres and SQLite.
    with op.batch_alter_table("share_links", schema=None) as batch_op:
        batch_op.add_column(sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True))

    bind = op.get_bind()
    rows = bind.execute(sa.text("SELECT id, created_at FROM share_links")).mappings().all()
    for row in rows:
        created_at = row["created_at"]
        if isinstance(created_at, str):
            # SQLite's default representation is ISO-like and may omit the timezone.
            created_at = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
        expires_at = _utc(created_at) + timedelta(seconds=DEFAULT_TTL_SECONDS)
        bind.execute(
            sa.text("UPDATE share_links SET expires_at = :expires_at WHERE id = :id"),
            {"id": row["id"], "expires_at": expires_at},
        )

    with op.batch_alter_table("share_links", schema=None) as batch_op:
        batch_op.alter_column("expires_at", existing_type=sa.DateTime(timezone=True), nullable=False)
        batch_op.create_index(batch_op.f("ix_share_links_expires_at"), ["expires_at"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("share_links", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_share_links_expires_at"))
        batch_op.drop_column("expires_at")
