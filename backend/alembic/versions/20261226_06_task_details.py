"""Persist task checklists and discussion threads."""

from alembic import op
import sqlalchemy as sa

revision = "20261226_06"
down_revision = "20261127_05"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("tasks", sa.Column("checklist", sa.JSON(), nullable=False, server_default="[]"))
    op.create_table(
        "task_comments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("task_id", sa.Integer(), sa.ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_task_comments_task_id", "task_comments", ["task_id"])


def downgrade():
    op.drop_table("task_comments")
    op.drop_column("tasks", "checklist")
