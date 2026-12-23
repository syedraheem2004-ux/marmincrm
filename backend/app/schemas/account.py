
from datetime import datetime
from enum import Enum

from pydantic import (
    BaseModel,
    Field,
    ConfigDict,
    HttpUrl,
    model_validator,
)


class AccountStatus(str, Enum):

    PROSPECT = "prospect"
    ONBOARDING = "onboarding"
    ACTIVE = "active"
    INACTIVE = "inactive"


class AccountCreate(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    company_name: str = Field(
        min_length=2,
        max_length=200
    )

    industry: str | None = Field(
        default=None,
        max_length=100
    )

    country: str = Field(
        min_length=2,
        max_length=100
    )

    website: HttpUrl | None = None

    erp_system: str | None = Field(
        default=None,
        max_length=100
    )

    owner_id: int | None = Field(
        default=None,
        gt=0
    )


class AccountUpdate(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    company_name: str | None = Field(
        default=None,
        min_length=2,
        max_length=200
    )

    industry: str | None = Field(
        default=None,
        max_length=100
    )

    country: str | None = Field(
        default=None,
        min_length=2,
        max_length=100
    )

    website: HttpUrl | None = None

    erp_system: str | None = Field(
        default=None,
        max_length=100
    )

    owner_id: int | None = Field(
        default=None,
        gt=0
    )

    @model_validator(mode="after")
    def validate_required_fields(self):

        for field in ("company_name", "country"):

            if (
                field in self.model_fields_set
                and getattr(self, field) is None
            ):
                raise ValueError(
                    f"{field} cannot be null"
                )

        return self


class AccountResponse(BaseModel):

    model_config = ConfigDict(
        from_attributes=True
    )

    id: int
    company_name: str
    industry: str | None
    country: str
    website: str | None
    erp_system: str | None
    status: AccountStatus
    owner_id: int | None
    created_at: datetime
    updated_at: datetime


class AccountListResponse(BaseModel):

    total: int
    page: int
    page_size: int
    accounts: list[AccountResponse]


class AccountStats(BaseModel):

    total_accounts: int
    prospects: int
    onboarding: int
    active: int
    inactive: int
