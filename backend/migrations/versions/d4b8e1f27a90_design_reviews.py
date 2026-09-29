"""design_reviews: senior designer sign-off on the designer agent's rooms

Revision ID: d4b8e1f27a90
Revises: c7f3a6d1e20b
Create Date: 2026-09-30
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d4b8e1f27a90"
down_revision: Union[str, None] = "c7f3a6d1e20b"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "design_reviews",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("user_id", sa.String(length=32), nullable=True),
        sa.Column("parent_id", sa.String(length=32), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("brief", sa.String(length=4000), nullable=False),
        sa.Column("room_id", sa.String(length=64), nullable=False),
        sa.Column("kit_id", sa.String(length=64), nullable=True),
        sa.Column("design", sa.JSON(), nullable=False),
        sa.Column("agent_note", sa.String(length=2000), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("markups", sa.JSON(), nullable=False),
        sa.Column("verdict_note", sa.String(length=2000), nullable=False),
        sa.Column("reviewer", sa.String(length=200), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("design_reviews", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_design_reviews_user_id"), ["user_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_design_reviews_parent_id"), ["parent_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_design_reviews_status"), ["status"], unique=False)
        batch_op.create_index(batch_op.f("ix_design_reviews_created_at"), ["created_at"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("design_reviews", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_design_reviews_created_at"))
        batch_op.drop_index(batch_op.f("ix_design_reviews_status"))
        batch_op.drop_index(batch_op.f("ix_design_reviews_parent_id"))
        batch_op.drop_index(batch_op.f("ix_design_reviews_user_id"))
    op.drop_table("design_reviews")
