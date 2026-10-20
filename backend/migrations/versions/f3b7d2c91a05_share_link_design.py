"""share links carry the shared design

Revision ID: f3b7d2c91a05
Revises: e6a1c9b3f412
Create Date: 2026-10-20

A short link (/s/<token>) opens the shared room in 3D, so the link stores the design: a small JSON
list of choices. Older links have none and show their picture only.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f3b7d2c91a05"
down_revision: Union[str, None] = "e6a1c9b3f412"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("share_links", schema=None) as batch_op:
        batch_op.add_column(sa.Column("design", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("share_links", schema=None) as batch_op:
        batch_op.drop_column("design")
