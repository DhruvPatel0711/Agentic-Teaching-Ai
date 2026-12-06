"""learner profile and observations

Revision ID: b52d1ef3a8c9
Revises: a41c0de5b7e2
Create Date: 2026-12-06 18:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = 'b52d1ef3a8c9'
down_revision: Union[str, Sequence[str], None] = 'a41c0de5b7e2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('conversations', sa.Column('reflected_count', sa.Integer(), server_default='0', nullable=False))
    op.create_table(
        'learner_profile',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('level_notes', sa.Text(), server_default='', nullable=False),
        sa.Column('goals', sa.Text(), server_default='', nullable=False),
        sa.Column('topics', postgresql.JSONB(astext_type=sa.Text()), server_default='{}', nullable=False),
        sa.Column('misconceptions', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=False),
        sa.Column('interests', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_table(
        'observations',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('conversation_id', sa.Uuid(), sa.ForeignKey('conversations.id', ondelete='SET NULL'), nullable=True),
        sa.Column('kind', sa.String(30), nullable=False),
        sa.Column('topic', sa.String(200), nullable=True),
        sa.Column('detail', sa.Text(), nullable=False),
        sa.Column('score', sa.Float(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_observations_conversation_id', 'observations', ['conversation_id'])
    op.create_index('ix_observations_created_at', 'observations', ['created_at'])


def downgrade() -> None:
    op.drop_table('observations')
    op.drop_table('learner_profile')
    op.drop_column('conversations', 'reflected_count')
