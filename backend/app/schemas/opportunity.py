
from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)


# ==========================================
# SALES STAGES
# ==========================================

class OpportunityStage(str, Enum):

    DISCOVERY = "discovery"
    PROPOSAL = "proposal"
    NEGOTIATION = "negotiation"
    CLOSED_WON = "closed_won"
    CLOSED_LOST = "closed_lost"


# ==========================================
# SUPPORTED CURRENCIES
# ==========================================

class OpportunityCurrency(str, Enum):

    USD = "USD"
    AED = "AED"
    SAR = "SAR"
    OMR = "OMR"
    BHD = "BHD"
    QAR = "QAR"
    KWD = "KWD"
    INR = "INR"
    EUR = "EUR"
    GBP = "GBP"


# ==========================================
# STAGE PROBABILITIES
# ==========================================

STAGE_PROBABILITIES = {
    OpportunityStage.DISCOVERY: 10,
    OpportunityStage.PROPOSAL: 40,
    OpportunityStage.NEGOTIATION: 70,
    OpportunityStage.CLOSED_WON: 100,
    OpportunityStage.CLOSED_LOST: 0,
}


# ==========================================
# REUSABLE FIELD TYPES
# ==========================================

MoneyAmount = Annotated[
    Decimal,
    Field(
        ge=Decimal("0"),
        max_digits=15,
        decimal_places=2,
        allow_inf_nan=False,
    ),
]

PositiveID = Annotated[int, Field(gt=0)]

OpportunityTitle = Annotated[
    str,
    Field(min_length=2, max_length=200),
]

LongText = Annotated[
    str,
    Field(max_length=5000),
]


# ==========================================
# BASE REQUEST SCHEMA
# ==========================================

class OpportunityBase(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid",
    )

    title: OpportunityTitle

    description: LongText | None = None

    estimated_value: MoneyAmount = Decimal("0.00")

    currency: OpportunityCurrency = OpportunityCurrency.USD

    expected_close_date: date | None = None

    notes: LongText | None = None

    @field_validator(
        "description",
        "notes",
        mode="before",
    )
    @classmethod
    def normalize_optional_text(cls, value):

        if isinstance(value, str):
            value = value.strip()
            return value or None

        return value

    @field_validator("currency", mode="before")
    @classmethod
    def normalize_currency(cls, value):

        if isinstance(value, str):
            return value.strip().upper()

        return value


# ==========================================
# CREATE OPPORTUNITY
# ==========================================

class OpportunityCreate(OpportunityBase):

    lead_id: PositiveID

    owner_id: PositiveID | None = None

    @field_validator("expected_close_date")
    @classmethod
    def validate_expected_close_date(cls, value):

        if value is not None and value < date.today():

            raise ValueError(
                "Expected close date cannot be in the past"
            )

        return value


# ==========================================
# UPDATE OPPORTUNITY
# ==========================================

class OpportunityUpdate(OpportunityBase):

    title: OpportunityTitle | None = None

    estimated_value: MoneyAmount | None = None

    currency: OpportunityCurrency | None = None

    owner_id: PositiveID | None = None

    @model_validator(mode="after")
    def validate_update(self):

        if not self.model_fields_set:

            raise ValueError(
                "At least one field must be provided"
            )

        required_fields = (
            "title",
            "estimated_value",
            "currency",
            "owner_id",
        )

        for field_name in required_fields:

            if (
                field_name in self.model_fields_set
                and getattr(self, field_name) is None
            ):

                raise ValueError(
                    f"{field_name} cannot be null"
                )

        if (
            "expected_close_date" in self.model_fields_set
            and self.expected_close_date is not None
            and self.expected_close_date < date.today()
        ):

            raise ValueError(
                "Expected close date cannot be in the past"
            )

        return self


# ==========================================
# UPDATE OPPORTUNITY STAGE
# ==========================================

class OpportunityStageUpdate(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid",
    )

    stage: OpportunityStage

    loss_reason: LongText | None = None

    @field_validator("loss_reason", mode="before")
    @classmethod
    def normalize_loss_reason(cls, value):

        if isinstance(value, str):
            value = value.strip()
            return value or None

        return value

    @model_validator(mode="after")
    def validate_stage_update(self):

        if self.stage == OpportunityStage.CLOSED_LOST:

            if not self.loss_reason:

                raise ValueError(
                    "Loss reason is required when "
                    "closing an opportunity as lost"
                )

        elif self.loss_reason is not None:

            raise ValueError(
                "Loss reason is only allowed for "
                "closed_lost opportunities"
            )

        return self


# ==========================================
# OPPORTUNITY RESPONSE
# ==========================================

class OpportunityResponse(BaseModel):

    model_config = ConfigDict(
        from_attributes=True,
    )

    id: PositiveID

    lead_id: PositiveID

    owner_id: PositiveID

    title: str

    description: str | None

    stage: OpportunityStage

    estimated_value: MoneyAmount

    currency: OpportunityCurrency

    probability: int = Field(ge=0, le=100)

    expected_close_date: date | None

    actual_close_date: date | None

    loss_reason: str | None

    notes: str | None

    created_at: datetime

    updated_at: datetime


# ==========================================
# PAGINATED OPPORTUNITY RESPONSE
# ==========================================

class OpportunityListResponse(BaseModel):

    total: int = Field(ge=0)

    page: int = Field(ge=1)

    page_size: int = Field(ge=1, le=100)

    opportunities: list[OpportunityResponse]


# ==========================================
# CURRENCY-SPECIFIC REVENUE STATISTICS
# ==========================================

class OpportunityCurrencyStats(BaseModel):

    currency: OpportunityCurrency

    total_pipeline_value: Decimal = Field(ge=0)

    weighted_pipeline_value: Decimal = Field(ge=0)

    closed_won_value: Decimal = Field(ge=0)

    closed_lost_value: Decimal = Field(ge=0)


# ==========================================
# OPPORTUNITY DASHBOARD STATISTICS
# ==========================================

class OpportunityStats(BaseModel):

    total_opportunities: int = Field(ge=0)

    discovery: int = Field(ge=0)

    proposal: int = Field(ge=0)

    negotiation: int = Field(ge=0)

    closed_won: int = Field(ge=0)

    closed_lost: int = Field(ge=0)

    open_opportunities: int = Field(ge=0)

    win_rate: float = Field(ge=0, le=100)

    revenue_by_currency: list[OpportunityCurrencyStats]
