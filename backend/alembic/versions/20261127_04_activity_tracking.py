"""Add persistent project activity tracking.

Revision ID: 20261127_04
Revises: 20261126_03
"""

from alembic import op
import sqlalchemy as sa

revision = "20261127_04"
down_revision = "20261126_03"
branch_labels = None
depends_on = None


def _add_updated_at(table_name):
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns(table_name)}
    if "updated_at" not in columns:
        op.add_column(
            table_name,
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.alter_column(table_name, "updated_at", server_default=None)


def upgrade():
    _add_updated_at("projects")
    _add_updated_at("project_members")
    _add_updated_at("announcements")

    tables = set(sa.inspect(op.get_bind()).get_table_names())
    if "project_activities" not in tables:
        op.create_table(
            "project_activities",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("project_id", sa.Integer(), nullable=False),
            sa.Column("actor_id", sa.Integer(), nullable=True),
            sa.Column("actor_name", sa.String(length=150), nullable=False),
            sa.Column("event_type", sa.String(length=60), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("related_type", sa.String(length=30), nullable=True),
            sa.Column("related_id", sa.Integer(), nullable=True),
            sa.Column("dedupe_key", sa.String(length=255), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.ForeignKeyConstraint(["actor_id"], ["users.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint(
                "project_id",
                "dedupe_key",
                name="uq_project_activities_project_dedupe",
            ),
        )
        op.alter_column("project_activities", "created_at", server_default=None)
        op.create_index("ix_project_activities_id", "project_activities", ["id"])
        op.create_index(
            "ix_project_activities_project_id_id",
            "project_activities",
            ["project_id", "id"],
        )


def downgrade():
    tables = set(sa.inspect(op.get_bind()).get_table_names())
    if "project_activities" in tables:
        op.drop_table("project_activities")

    for table_name in ("announcements", "project_members", "projects"):
        columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns(table_name)}
        if "updated_at" in columns:
            op.drop_column(table_name, "updated_at")
