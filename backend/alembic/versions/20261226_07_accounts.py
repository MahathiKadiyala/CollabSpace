"""Email ownership and single-use verification codes."""
from alembic import op
import sqlalchemy as sa

revision = "20261226_07"
down_revision = "20261226_06"
branch_labels = None
depends_on = None


def upgrade():
    for name in ("email_verified", "two_step"):
        op.add_column("users", sa.Column(name, sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table(
        "account_codes",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("purpose", sa.String(12), primary_key=True),
        sa.Column("digest", sa.String(64), nullable=False),
        sa.Column("expires", sa.DateTime(), nullable=False),
    )


def downgrade():
    op.drop_table("account_codes")
    op.drop_column("users", "two_step")
    op.drop_column("users", "email_verified")
