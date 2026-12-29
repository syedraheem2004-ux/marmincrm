from sqlalchemy import Table, Column, Integer, String, ForeignKey
from sqlalchemy.dialects.postgresql import JSONB
from app.database.base import Base

projects = Table(
    "crm_projects",
    Base.metadata,
    Column("code", String(80), primary_key=True),
    Column(
        "account_id", Integer, ForeignKey("accounts.id"), nullable=False, index=True
    ),
    Column("version", Integer, nullable=False),
    Column("payload", JSONB, nullable=False),
)
