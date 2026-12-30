from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class WorkItem(Base):
    __tablename__ = "work_items"
    __table_args__ = (Index("work_by_account", "account_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(16), index=True)
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"))
    project_code: Mapped[str | None] = mapped_column(ForeignKey("crm_projects.code"))
    title: Mapped[str] = mapped_column(String(200))
    details: Mapped[str] = mapped_column(String(5000))
    status: Mapped[str] = mapped_column(String(24))
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    assignee: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    category: Mapped[str] = mapped_column(String(100), server_default="General")
    priority: Mapped[str] = mapped_column(String(10), server_default="normal")
    deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sla_notified: Mapped[bool] = mapped_column(server_default="false")
    escalated: Mapped[bool] = mapped_column(server_default="false")
    updated_at: Mapped[datetime] = mapped_column(
        server_default=func.now(), onupdate=func.now()
    )
