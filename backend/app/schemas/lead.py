from datetime import datetime
from enum import Enum

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)


# ==========================================
# LEAD ENUMS
# ==========================================

class LeadStatus(str, Enum):
    NEW = "new"
    CONTACTED = "contacted"
    QUALIFIED = "qualified"
    UNQUALIFIED = "unqualified"
    CONVERTED = "converted"


class LeadPriority(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class LeadSource(str, Enum):
    WEBSITE = "website"
    REFERRAL = "referral"
    LINKEDIN = "linkedin"
    COLD_OUTREACH = "cold_outreach"
    PARTNER = "partner"
    EVENT = "event"
    OTHER = "other"


# ==========================================
# LEAD BASE SCHEMA
# ==========================================

class LeadBase(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid",
    )

    company_name: str = Field(
        min_length=2,
        max_length=200,
    )

    contact_name: str | None = Field(
        default=None,
        max_length=150,
    )

    email: EmailStr | None = None

    phone: str | None = Field(
        default=None,
        max_length=30,
    )

    country: str = Field(
        min_length=2,
        max_length=100,
    )

    industry: str | None = Field(
        default=None,
        max_length=100,
    )

    erp_system: str | None = Field(
        default=None,
        max_length=100,
    )

    source: LeadSource = LeadSource.OTHER

    priority: LeadPriority = LeadPriority.MEDIUM

    notes: str | None = Field(
        default=None,
        max_length=5000,
    )

    @field_validator(
        "contact_name",
        "email",
        "phone",
        "industry",
        "erp_system",
        "notes",
        mode="before",
    )
    @classmethod
    def normalize_optional_fields(cls, value):
        if isinstance(value, str):
            value = value.strip()
            return value or None

        return value

    @field_validator("email")
    @classmethod
    def validate_email_length(cls, value):
        if value is not None and len(value) > 255:
            raise ValueError(
                "Email must not exceed 255 characters"
            )

        return value

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value):
        if value is None:
            return value

        allowed = "0123456789+()- "

        if any(char not in allowed for char in value):
            raise ValueError(
                "Phone number contains invalid characters"
            )

        if value.count("+") > 1 or (
            "+" in value and not value.startswith("+")
        ):
            raise ValueError(
                "Plus sign must appear only at the beginning"
            )

        digits = "".join(
            char for char in value if char.isdigit()
        )

        if not 7 <= len(digits) <= 15:
            raise ValueError(
                "Phone number must contain 7 to 15 digits"
            )

        return value


# ==========================================
# CREATE LEAD SCHEMA
# ==========================================

class LeadCreate(LeadBase):

    owner_id: int | None = Field(
        default=None,
        gt=0,
    )


# ==========================================
# UPDATE LEAD SCHEMA
# ==========================================

class LeadUpdate(LeadBase):

    company_name: str | None = Field(
        default=None,
        min_length=2,
        max_length=200,
    )

    country: str | None = Field(
        default=None,
        min_length=2,
        max_length=100,
    )

    source: LeadSource | None = None

    priority: LeadPriority | None = None

    owner_id: int | None = Field(
        default=None,
        gt=0,
    )

    @model_validator(mode="after")
    def validate_required_fields(self):

        required_fields = (
            "company_name",
            "country",
            "source",
            "priority",
            "owner_id",
        )

        for field in required_fields:
            if (
                field in self.model_fields_set
                and getattr(self, field) is None
            ):
                raise ValueError(
                    f"{field} cannot be null"
                )

        if not self.model_fields_set:
            raise ValueError(
                "Provide at least one field to update"
            )

        return self


# ==========================================
# STATUS UPDATE SCHEMA
# ==========================================

class LeadStatusUpdate(BaseModel):

    model_config = ConfigDict(
        extra="forbid",
    )

    status: LeadStatus

    @field_validator("status")
    @classmethod
    def prevent_direct_conversion(cls, value):

        if value == LeadStatus.CONVERTED:
            raise ValueError(
                "Close an opportunity as won to convert this lead"
            )

        return value


# ==========================================
# LEAD RESPONSE SCHEMA
# ==========================================

class LeadResponse(BaseModel):

    model_config = ConfigDict(
        from_attributes=True,
    )

    id: int

    company_name: str

    contact_name: str | None

    email: EmailStr | None

    phone: str | None

    country: str

    industry: str | None

    erp_system: str | None

    source: LeadSource

    status: LeadStatus

    priority: LeadPriority

    notes: str | None

    owner_id: int

    converted_account_id: int | None

    created_at: datetime

    updated_at: datetime


# ==========================================
# PAGINATED LEAD RESPONSE
# ==========================================

class LeadListResponse(BaseModel):

    total: int

    page: int

    page_size: int

    leads: list[LeadResponse]


# ==========================================
# LEAD STATISTICS
# ==========================================

class LeadStats(BaseModel):

    total_leads: int

    new: int

    contacted: int

    qualified: int

    unqualified: int

    converted: int

    high_priority: int

    conversion_rate: float = Field(
        ge=0,
        le=100,
    )