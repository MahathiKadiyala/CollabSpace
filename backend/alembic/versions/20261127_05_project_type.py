"""Add the project type column through Alembic.

Revision ID: 20261127_05
Revises: 20261127_04
"""

from alembic import op
import sqlalchemy as sa

revision = "20261127_05"
down_revision = "20261127_04"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    columns = {column["name"] for column in sa.inspect(bind).get_columns("projects")}
    if "type" not in columns:
        column_type = sa.String(length=50)
        op.add_column(
            "projects",
            sa.Column("type", column_type, nullable=False, server_default="Project"),
        )
        if bind.dialect.name == "sqlite":
            with op.batch_alter_table("projects") as batch:
                batch.alter_column(
                    "type",
                    existing_type=column_type,
                    existing_nullable=False,
                    server_default=None,
                )
        else:
            op.alter_column("projects", "type", server_default=None)

    auth_session_indexes = {
        index["name"] for index in sa.inspect(bind).get_indexes("auth_sessions")
    }
    if "ix_auth_sessions_id" not in auth_session_indexes:
        op.create_index("ix_auth_sessions_id", "auth_sessions", ["id"], unique=False)


def downgrade():
    raise NotImplementedError("Restore a backup instead of downgrading project type data.")
