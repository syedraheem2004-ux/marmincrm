"""Account-linked implementation projects. Preserve historical operations."""

import sqlalchemy as sa
from alembic import op
from app.models.projects import projects

revision = "d061projects"
down_revision = "c03147aa2026"


def upgrade():
    projects.create(op.get_bind())
    op.add_column(
        "work_items",
        sa.Column("project_code", sa.String(80), sa.ForeignKey("crm_projects.code")),
    )


def downgrade():
    op.drop_column("work_items", "project_code")
    projects.drop(op.get_bind())
