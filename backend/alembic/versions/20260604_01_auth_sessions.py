"""Add opaque auth sessions and case-insensitive email uniqueness.

Revision ID: 20260604_01
Revises:
Create Date: 2026-06-04
"""

from alembic import op
import sqlalchemy as sa

revision = "20260604_01"
down_revision = "20260603_00"
branch_labels = None
depends_on = None


def _index_names(bind, table_name):
    if bind.dialect.name == "sqlite":
        rows = bind.execute(
            sa.text(
                "SELECT name FROM sqlite_master "
                "WHERE type = 'index' AND tbl_name = :table_name"
            ),
            {"table_name": table_name},
        )
        return {row[0] for row in rows}
    return {index["name"] for index in sa.inspect(bind).get_indexes(table_name)}


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "auth_sessions" not in tables:
        op.create_table(
            "auth_sessions",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("token_hash", sa.String(length=64), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_auth_sessions_user_id", "auth_sessions", ["user_id"], unique=False)

    session_indexes = _index_names(bind, "auth_sessions")
    if "ix_auth_sessions_token_hash" not in session_indexes:
        op.create_index(
            "ix_auth_sessions_token_hash",
            "auth_sessions",
            ["token_hash"],
            unique=True,
        )

    index_names = _index_names(bind, "users")
    if "uq_users_email_lower" not in index_names:
        op.create_index(
            "uq_users_email_lower",
            "users",
            [sa.text("lower(email)")],
            unique=True,
        )


def downgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    if "auth_sessions" in tables:
        op.drop_table("auth_sessions")

    if "users" in tables:
        index_names = {index["name"] for index in sa.inspect(bind).get_indexes("users")}
        if "uq_users_email_lower" in index_names:
            op.drop_index("uq_users_email_lower", table_name="users")
