import sqlalchemy as sa
from app.database.base import Base

notifications = sa.Table(
    "employee_notifications",
    Base.metadata,
    sa.Column("id", sa.Integer, primary_key=True),
    sa.Column("recipient", sa.ForeignKey("users.id"), nullable=False, index=True),
    sa.Column("message", sa.Text, nullable=False),
    sa.Column("link", sa.Text, nullable=False),
    sa.Column("created", sa.DateTime(timezone=True), server_default=sa.func.now()),
    sa.Column("seen", sa.Boolean, nullable=False, server_default="false"),
)
