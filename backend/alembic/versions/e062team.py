"""Employee activation, recovery and inbox."""

import sqlalchemy as sa
from alembic import op
from app.models.team import notifications

revision = "e062team"
down_revision = "d061projects"


def upgrade():
    op.add_column(
        "users",
        sa.Column("initial_login", sa.Boolean, nullable=False, server_default="false"),
    )
    op.add_column("users", sa.Column("reset_sent", sa.DateTime(timezone=True)))
    op.add_column(
        "work_items",
        sa.Column("sla_notified", sa.Boolean, nullable=False, server_default="false"),
    )
    notifications.create(op.get_bind())


def downgrade():
    notifications.drop(op.get_bind())
    op.drop_column("work_items", "sla_notified")
    op.drop_column("users", "reset_sent")
    op.drop_column("users", "initial_login")
