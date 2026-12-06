"""conversation documents

Revision ID: d3f1a8b6c2e7
Revises: c7d2e9a1f340
Create Date: 2026-12-07 14:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'd3f1a8b6c2e7'
down_revision: Union[str, Sequence[str], None] = 'c7d2e9a1f340'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'conversation_documents',
        sa.Column('conversation_id', sa.Uuid(), sa.ForeignKey('conversations.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('document_id', sa.Uuid(), sa.ForeignKey('documents.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    # Materials uploaded before this change were shared by every chat: keep them available to the
    # conversations that already exist, so nothing the learner relied on disappears.
    op.execute(
        "INSERT INTO conversation_documents (conversation_id, document_id) "
        "SELECT c.id, d.id FROM conversations c CROSS JOIN documents d"
    )


def downgrade() -> None:
    op.drop_table('conversation_documents')
