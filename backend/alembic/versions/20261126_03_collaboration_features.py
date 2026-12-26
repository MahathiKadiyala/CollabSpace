"""Add persistent collaboration metadata and notifications.

Revision ID: 20261126_03
Revises: 20261126_02
"""

from alembic import op
import sqlalchemy as sa

revision = "20261126_03"
down_revision = "20261126_02"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    file_columns = {column["name"] for column in inspector.get_columns("files")}
    if "storage_key" not in file_columns:
        op.add_column("files", sa.Column("storage_key", sa.String(length=255), nullable=True))
    if "size_bytes" not in file_columns:
        op.add_column("files", sa.Column("size_bytes", sa.Integer(), nullable=True))

    task_columns = {column["name"] for column in sa.inspect(bind).get_columns("tasks")}
    if "updated_at" not in task_columns:
        op.add_column(
            "tasks",
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.alter_column("tasks", "updated_at", server_default=None)

    tables = set(sa.inspect(bind).get_table_names())
    if "notifications" not in tables:
        op.create_table(
            "notifications",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("project_id", sa.Integer(), nullable=True),
            sa.Column("kind", sa.String(length=50), nullable=False),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("related_id", sa.Integer(), nullable=True),
            sa.Column("link", sa.String(length=500), nullable=True),
            sa.Column("dedupe_key", sa.String(length=255), nullable=False),
            sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column("read_at", sa.DateTime(), nullable=True),
            sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("user_id", "dedupe_key", name="uq_notifications_user_dedupe_key"),
        )
        op.alter_column("notifications", "is_read", server_default=None)
        op.alter_column("notifications", "created_at", server_default=None)
        op.create_index("ix_notifications_id", "notifications", ["id"])
        op.create_index("ix_notifications_user_id", "notifications", ["user_id"])
        op.create_index("ix_notifications_project_id", "notifications", ["project_id"])
        op.create_index(
            "ix_notifications_user_read_created",
            "notifications",
            ["user_id", "is_read", "created_at"],
        )


def downgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    if "notifications" in tables:
        op.drop_table("notifications")

    task_columns = {column["name"] for column in sa.inspect(bind).get_columns("tasks")}
    if "updated_at" in task_columns:
        op.drop_column("tasks", "updated_at")

    file_columns = {column["name"] for column in sa.inspect(bind).get_columns("files")}
    if "size_bytes" in file_columns:
        op.drop_column("files", "size_bytes")
    if "storage_key" in file_columns:
        op.drop_column("files", "storage_key")
