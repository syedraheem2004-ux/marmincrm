
from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    Numeric,
    Date,
    DateTime,
    ForeignKey,
    CheckConstraint,
    Index,
    func,
    text,
)

from app.database.base import Base


class Opportunity(Base):

    __tablename__ = "opportunities"

    __table_args__ = (

        CheckConstraint(
            "stage IN ("
            "'discovery', "
            "'proposal', "
            "'negotiation', "
            "'closed_won', "
            "'closed_lost'"
            ")",
            name="ck_opportunities_stage",
        ),

        CheckConstraint(
            "estimated_value >= 0",
            name="ck_opportunities_estimated_value",
        ),

        CheckConstraint(
            "probability >= 0 AND probability <= 100",
            name="ck_opportunities_probability",
        ),

        CheckConstraint(
            "currency ~ '^[A-Z]{3}$'",
            name="ck_opportunities_currency",
        ),

        CheckConstraint(
            "("
            "stage = 'discovery' AND probability = 10"
            ") OR ("
            "stage = 'proposal' AND probability = 40"
            ") OR ("
            "stage = 'negotiation' AND probability = 70"
            ") OR ("
            "stage = 'closed_won' AND probability = 100"
            ") OR ("
            "stage = 'closed_lost' AND probability = 0"
            ")",
            name="ck_opportunities_stage_probability",
        ),

        CheckConstraint(
            "("
            "stage IN ('closed_won', 'closed_lost') "
            "AND actual_close_date IS NOT NULL"
            ") OR ("
            "stage NOT IN ('closed_won', 'closed_lost') "
            "AND actual_close_date IS NULL"
            ")",
            name="ck_opportunities_close_date",
        ),

        CheckConstraint(
            "("
            "stage = 'closed_lost' "
            "AND loss_reason IS NOT NULL "
            "AND length(trim(loss_reason)) > 0"
            ") OR ("
            "stage <> 'closed_lost' "
            "AND loss_reason IS NULL"
            ")",
            name="ck_opportunities_loss_reason",
        ),

        Index(
            "uq_opportunities_one_open_per_lead",
            "lead_id",
            unique=True,
            postgresql_where=text(
                "stage IN "
                "('discovery', 'proposal', 'negotiation')"
            ),
        ),
    )

    id = Column(
        Integer,
        primary_key=True,
    )

    lead_id = Column(
        Integer,
        ForeignKey("leads.id"),
        nullable=False,
        index=True,
    )

    owner_id = Column(
        Integer,
        ForeignKey("users.id"),
        nullable=False,
        index=True,
    )

    title = Column(
        String(200),
        nullable=False,
    )

    description = Column(
        Text,
        nullable=True,
    )

    stage = Column(
        String(30),
        nullable=False,
        default="discovery",
        server_default="discovery",
        index=True,
    )

    estimated_value = Column(
        Numeric(15, 2),
        nullable=False,
        default=0,
        server_default="0",
    )

    currency = Column(
        String(3),
        nullable=False,
        default="USD",
        server_default="USD",
    )

    probability = Column(
        Integer,
        nullable=False,
        default=10,
        server_default="10",
    )

    expected_close_date = Column(
        Date,
        nullable=True,
    )

    actual_close_date = Column(
        Date,
        nullable=True,
    )

    loss_reason = Column(
        Text,
        nullable=True,
    )

    notes = Column(
        Text,
        nullable=True,
    )

    created_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
