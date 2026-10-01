"""order_requests: workshop order requests from a design's checkout

Revision ID: e6a1c9b3f412
Revises: d4b8e1f27a90
Create Date: 2026-10-01
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e6a1c9b3f412"
down_revision: Union[str, None] = "d4b8e1f27a90"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "order_requests",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("user_id", sa.String(length=32), nullable=True),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("phone", sa.String(length=40), nullable=False),
        sa.Column("design", sa.JSON(), nullable=False),
        sa.Column("lines", sa.JSON(), nullable=False),
        sa.Column("total", sa.Integer(), nullable=False),
        sa.Column("deposit", sa.Integer(), nullable=False),
        sa.Column("note", sa.String(length=2000), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("order_requests", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_order_requests_user_id"), ["user_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_order_requests_status"), ["status"], unique=False)
        batch_op.create_index(batch_op.f("ix_order_requests_created_at"), ["created_at"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("order_requests", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_order_requests_created_at"))
        batch_op.drop_index(batch_op.f("ix_order_requests_status"))
        batch_op.drop_index(batch_op.f("ix_order_requests_user_id"))
    op.drop_table("order_requests")
