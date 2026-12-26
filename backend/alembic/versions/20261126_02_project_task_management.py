"""Add project planning fields and invitations.

Revision ID: 20261126_02
Revises: 20260604_01
"""

from alembic import op
import sqlalchemy as sa

revision = "20261126_02"
down_revision = "20260604_01"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    project_columns = {column["name"] for column in inspector.get_columns("projects")}
    if "category" not in project_columns:
        op.add_column(
            "projects",
            sa.Column("category", sa.String(80), nullable=False, server_default="General"),
        )
        op.alter_column("projects", "category", server_default=None)
    if "start_date" not in project_columns:
        op.add_column("projects", sa.Column("start_date", sa.Date(), nullable=True))

    bind.execute(
        sa.text(
            "UPDATE tasks SET status = CASE lower(replace(status, ' ', '_')) "
            "WHEN 'to_do' THEN 'todo' WHEN 'todo' THEN 'todo' "
            "WHEN 'in_progress' THEN 'in_progress' WHEN 'review' THEN 'review' "
            "WHEN 'completed' THEN 'completed' ELSE status END"
        )
    )
    bind.execute(
        sa.text(
            "UPDATE tasks SET priority = CASE lower(priority) "
            "WHEN 'low' THEN 'low' WHEN 'medium' THEN 'medium' "
            "WHEN 'high' THEN 'high' WHEN 'urgent' THEN 'urgent' ELSE priority END"
        )
    )
    bind.execute(
        sa.text(
            "UPDATE projects SET progress = COALESCE(("
            "SELECT CAST(ROUND(100.0 * SUM(CASE WHEN tasks.status = 'completed' THEN 1 ELSE 0 END) "
            "/ NULLIF(COUNT(*), 0)) AS INTEGER) FROM tasks WHERE tasks.project_id = projects.id"
            "), 0)"
        )
    )

    member_constraints = {
        constraint.get("name")
        for constraint in sa.inspect(bind).get_unique_constraints("project_members")
    }
    if "uq_project_members_project_user" not in member_constraints:
        duplicate = bind.execute(
            sa.text(
                "SELECT project_id, user_id FROM project_members "
                "GROUP BY project_id, user_id HAVING COUNT(*) > 1 LIMIT 1"
            )
        ).first()
        if duplicate:
            raise RuntimeError(
                "Duplicate project membership records exist; resolve them before applying this migration"
            )
        op.create_unique_constraint(
            "uq_project_members_project_user",
            "project_members",
            ["project_id", "user_id"],
        )

    tables = set(sa.inspect(bind).get_table_names())
    if "project_invitations" not in tables:
        op.create_table(
            "project_invitations",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("project_id", sa.Integer(), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("invited_by_id", sa.Integer(), nullable=False),
            sa.Column("role", sa.String(length=20), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("responded_at", sa.DateTime(), nullable=True),
            sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["invited_by_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("project_id", "user_id", name="uq_project_invitations_project_user"),
        )
        op.create_index("ix_project_invitations_project_id", "project_invitations", ["project_id"])
        op.create_index("ix_project_invitations_user_id", "project_invitations", ["user_id"])
        op.create_index("ix_project_invitations_id", "project_invitations", ["id"])

    indexes = {index["name"] for index in sa.inspect(bind).get_indexes("tasks")}
    if "ix_tasks_project_id" not in indexes:
        op.create_index("ix_tasks_project_id", "tasks", ["project_id"])
    if "ix_tasks_assigned_to" not in indexes:
        op.create_index("ix_tasks_assigned_to", "tasks", ["assigned_to"])


def downgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    if "project_invitations" in tables:
        op.drop_table("project_invitations")

    indexes = {index["name"] for index in sa.inspect(bind).get_indexes("tasks")}
    if "ix_tasks_project_id" in indexes:
        op.drop_index("ix_tasks_project_id", table_name="tasks")
    if "ix_tasks_assigned_to" in indexes:
        op.drop_index("ix_tasks_assigned_to", table_name="tasks")

    member_constraints = {
        constraint.get("name")
        for constraint in sa.inspect(bind).get_unique_constraints("project_members")
    }
    if "uq_project_members_project_user" in member_constraints:
        op.drop_constraint("uq_project_members_project_user", "project_members", type_="unique")

    project_columns = {column["name"] for column in sa.inspect(bind).get_columns("projects")}
    if "start_date" in project_columns:
        op.drop_column("projects", "start_date")
    if "category" in project_columns:
        op.drop_column("projects", "category")
