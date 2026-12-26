"""Account onboarding and support requests."""
from alembic import op
import sqlalchemy as sa

revision = "ab124de301ac"
down_revision = "f2753288cac9"


def upgrade():
    op.create_table(
        "work_items",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("account_id", sa.Integer, sa.ForeignKey("accounts.id"), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("details", sa.String(5000), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("created_by", sa.Integer, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_work_items_kind", "work_items", ["kind"])


def downgrade():
    op.drop_table("work_items")
