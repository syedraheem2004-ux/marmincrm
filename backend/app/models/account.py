
from datetime import datetime

from sqlalchemy import (
    String,
    ForeignKey,
    DateTime,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class Account(Base):

    __tablename__ = "accounts"

    id: Mapped[int] = mapped_column(
        primary_key=True
    )

    company_name: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
        index=True
    )

    industry: Mapped[str | None] = mapped_column(
        String(100)
    )

    country: Mapped[str] = mapped_column(
        String(100),
        nullable=False
    )

    website: Mapped[str | None] = mapped_column(
        String(255)
    )

    erp_system: Mapped[str | None] = mapped_column(
        String(100)
    )

    status: Mapped[str] = mapped_column(
        String(50),
        default="prospect",
        nullable=False
    )

    owner_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id")
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )
