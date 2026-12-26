
from fastapi import HTTPException
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models.account import Account
from app.models.user import User

from app.schemas.account import (
    AccountCreate,
    AccountUpdate,
    AccountStatus,
)


def validate_owner(
    db: Session,
    owner_id: int | None
):

    if owner_id is None:
        return

    owner = db.get(User, owner_id)

    if owner is None or not owner.is_active:

        raise HTTPException(
            status_code=400,
            detail="Invalid or inactive account owner"
        )


def validate_website(website):

    if website is None:
        return None

    website = str(website)

    if len(website) > 255:

        raise HTTPException(
            status_code=422,
            detail="Website URL is too long"
        )

    return website


def create_account(
    db: Session,
    data: AccountCreate,
    owner_id: int
):

    validate_owner(db, owner_id)

    account = Account(
        company_name=data.company_name,
        industry=data.industry,
        country=data.country,
        website=validate_website(data.website),
        erp_system=data.erp_system,
        status=AccountStatus.PROSPECT.value,
        owner_id=owner_id
    )

    db.add(account)
    db.commit()
    db.refresh(account)

    return account


def get_account(
    db: Session,
    account_id: int
):

    account = db.get(Account, account_id)

    if account is None:

        raise HTTPException(
            status_code=404,
            detail="Customer account not found"
        )

    return account


def list_accounts(
    db: Session,
    search: str | None = None,
    status: AccountStatus | None = None,
    industry: str | None = None,
    erp_system: str | None = None,
    page: int = 1,
    page_size: int = 20
):

    filters = []

    if search:

        filters.append(
            Account.company_name.icontains(
                search.strip(),
                autoescape=True
            )
        )

    if status:

        filters.append(
            Account.status == status.value
        )

    if industry:

        filters.append(
            Account.industry.icontains(
                industry.strip(),
                autoescape=True
            )
        )

    if erp_system:

        filters.append(
            Account.erp_system.icontains(
                erp_system.strip(),
                autoescape=True
            )
        )

    total = db.scalar(
        select(func.count(Account.id))
        .where(*filters)
    ) or 0

    statement = (
        select(Account)
        .where(*filters)
        .order_by(
            Account.created_at.desc(),
            Account.id.desc()
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
    )

    accounts = db.scalars(statement).all()

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "accounts": accounts
    }


def update_account(
    db: Session,
    account: Account,
    data: AccountUpdate
):

    if account.status == AccountStatus.INACTIVE.value:

        raise HTTPException(
            status_code=409,
            detail="Archived accounts cannot be edited"
        )

    updates = data.model_dump(
        exclude_unset=True
    )

    if "owner_id" in updates:

        validate_owner(
            db,
            updates["owner_id"]
        )

    if "website" in updates:

        updates["website"] = validate_website(
            updates["website"]
        )

    for field, value in updates.items():

        setattr(account, field, value)

    db.commit()
    db.refresh(account)

    return account


def archive_account(
    db: Session,
    account: Account
):

    db.refresh(account, with_for_update=True)
    if account.status == "onboarding":
        raise HTTPException(409, "Complete onboarding before archiving this account")
    account.status = AccountStatus.INACTIVE.value

    db.commit()
    db.refresh(account)

    return account


def get_account_stats(db: Session):

    rows = db.execute(
        select(
            Account.status,
            func.count(Account.id)
        ).group_by(Account.status)
    ).all()

    counts = {
        status: count
        for status, count in rows
    }

    return {
        "total_accounts": sum(counts.values()),
        "prospects": counts.get("prospect", 0),
        "onboarding": counts.get("onboarding", 0),
        "active": counts.get("active", 0),
        "inactive": counts.get("inactive", 0)
    }
