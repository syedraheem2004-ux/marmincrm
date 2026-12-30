
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
)
from sqlalchemy.orm import Session

from app.database.connection import get_db

from app.dependencies.auth import (
    get_current_user,
    require_roles,
)

from app.models.user import User
from app.models.role import Role
from app.core.config import settings

from app.schemas.account import (
    AccountCreate,
    AccountUpdate,
    AccountResponse,
    AccountListResponse,
    AccountStats,
    AccountStatus,
)

from app.services import account_service


router = APIRouter(
    prefix="/api/v1/accounts",
    tags=["Customer Accounts"]
)


MANAGER_ROLES = (
    "Super Admin",
    "Sales Manager",
)


@router.post(
    "",
    response_model=AccountResponse,
    status_code=201
)
def create_customer(
    data: AccountCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            "Super Admin",
            "Sales Manager",
            "Sales Executive"
        )
    )
):

    role = db.get(Role, current_user.role_id)

    owner_id = current_user.id

    if settings.SINGLE_ADMIN and data.owner_id not in (None,current_user.id):
        raise HTTPException(403,"Account ownership is automatic")
    if data.owner_id is not None:

        if role.name in MANAGER_ROLES:

            owner_id = data.owner_id

        elif data.owner_id != current_user.id:

            raise HTTPException(
                status_code=403,
                detail="Cannot assign accounts to other employees"
            )

    return account_service.create_account(
        db,
        data,
        owner_id
    )


@router.get(
    "",
    response_model=AccountListResponse
)
def list_customers(
    search: str | None = Query(
        default=None,
        max_length=200
    ),
    status: AccountStatus | None = None,
    industry: str | None = Query(
        default=None,
        max_length=100
    ),
    erp_system: str | None = Query(
        default=None,
        max_length=100
    ),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(
        default=20,
        ge=1,
        le=100
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    )
):

    return account_service.list_accounts(
        db=db,
        search=search,
        status=status,
        industry=industry,
        erp_system=erp_system,
        page=page,
        page_size=page_size
    )


@router.get(
    "/stats",
    response_model=AccountStats
)
def customer_statistics(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    )
):

    return account_service.get_account_stats(db)


@router.get(
    "/{account_id}",
    response_model=AccountResponse
)
def get_customer(
    account_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    )
):

    return account_service.get_account(
        db,
        account_id
    )


@router.patch(
    "/{account_id}",
    response_model=AccountResponse
)
def update_customer(
    account_id: int,
    data: AccountUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            "Super Admin",
            "Sales Manager",
            "Sales Executive",
            "Account Manager"
        )
    )
):

    account = account_service.get_account(
        db,
        account_id
    )

    role = db.get(Role, current_user.role_id)

    if settings.SINGLE_ADMIN and "owner_id" in data.model_fields_set and data.owner_id != current_user.id:
        raise HTTPException(403,"Account ownership is automatic")
    if role.name not in MANAGER_ROLES:

        if account.owner_id != current_user.id:

            raise HTTPException(
                status_code=403,
                detail="You can only edit assigned accounts"
            )

        if "owner_id" in data.model_fields_set:

            raise HTTPException(
                status_code=403,
                detail="Only managers can change account ownership"
            )

    return account_service.update_account(
        db,
        account,
        data
    )


@router.patch(
    "/{account_id}/archive",
    response_model=AccountResponse
)
def archive_customer(
    account_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            "Super Admin",
            "Sales Manager"
        )
    )
):

    account = account_service.get_account(
        db,
        account_id
    )

    return account_service.archive_account(
        db,
        account
    )
