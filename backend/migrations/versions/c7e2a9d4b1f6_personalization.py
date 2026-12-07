"""Personalization: what to call the learner, how they like answers, and the tutor's notes on how they learn.

Revision ID: c7e2a9d4b1f6
Revises: b5d8e3f1a2c4
"""

import sqlalchemy as sa
from alembic import op

revision = "c7e2a9d4b1f6"
down_revision = "b5d8e3f1a2c4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for name in ("name", "style", "language", "about"):
        op.add_column("learner_profile", sa.Column(name, sa.Text(), nullable=False, server_default=""))


def downgrade() -> None:
    for name in ("about", "language", "style", "name"):
        op.drop_column("learner_profile", name)
