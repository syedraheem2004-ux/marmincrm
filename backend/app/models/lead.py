from datetime import datetime

from sqlalchemy import (
    String,
    Integer,
    Text,
    ForeignKey,
    DateTime,
    CheckConstraint,
    func,
)

from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class Lead(Base):

    __tablename__ = "leads"

    __table_args__ = (
        CheckConstraint(
            "status IN ('new', 'contacted', "
            "'qualified', 'unqualified', 'converted')",
            name="ck_leads_status",
        ),
        CheckConstraint(
            "priority IN ('low', 'medium', 'high')",
            name="ck_leads_priority",
        ),
        CheckConstraint(
            "source IN ('website', 'referral', "
            "'linkedin', 'cold_outreach', "
            "'partner', 'event', 'other')",
            name="ck_leads_source",
        ),
        CheckConstraint(
            "(status = 'converted' AND "
            "converted_account_id IS NOT NULL) OR "
            "(status != 'converted' AND "
            "converted_account_id IS NULL)",
            name="ck_leads_conversion",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    company_name: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
        index=True,
    )

    contact_name: Mapped[str | None] = mapped_column(
        String(150),
        nullable=True,
    )

    email: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
        index=True,
    )

    phone: Mapped[str | None] = mapped_column(
        String(30),
        nullable=True,
    )

    country: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    industry: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )

    erp_system: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )

    source: Mapped[str] = mapped_column(
        String(50),
        default="other",
        server_default="other",
        nullable=False,
    )

    status: Mapped[str] = mapped_column(
        String(50),
        default="new",
        server_default="new",
        nullable=False,
        index=True,
    )

    priority: Mapped[str] = mapped_column(
        String(20),
        default="medium",
        server_default="medium",
        nullable=False,
    )

    notes: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    owner_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"),
        nullable=False,
        index=True,
    )

    converted_account_id: Mapped[int | None] = (
        mapped_column(
            ForeignKey("accounts.id"),
            nullable=True,
            index=True,
        )
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )