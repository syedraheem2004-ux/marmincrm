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
from app.models.lead import Lead

from app.schemas.lead import (
    LeadCreate,
    LeadUpdate,
    LeadResponse,
    LeadListResponse,
    LeadStats,
    LeadStatus,
    LeadPriority,
    LeadSource,
    LeadStatusUpdate,
)

from app.services import lead_service


router = APIRouter(
    prefix="/api/v1/leads",
    tags=["Lead Management"],
)


MANAGER_ROLES = (
    "Super Admin",
    "Sales Manager",
)

SALES_ROLES = (
    "Super Admin",
    "Sales Manager",
    "Sales Executive",
)


# ==========================================
# HELPER: GET EMPLOYEE ROLE
# ==========================================

def get_role_name(
    db: Session,
    user: User,
):

    role = db.get(
        Role,
        user.role_id,
    )

    if role is None:
        raise HTTPException(
            status_code=403,
            detail="No role assigned",
        )

    return role.name


# ==========================================
# HELPER: CHECK LEAD OWNERSHIP
# ==========================================

def check_edit_permission(
    lead: Lead,
    current_user: User,
    role_name: str,
):

    if role_name in MANAGER_ROLES:
        return

    if (
        role_name != "Sales Executive"
        or lead.owner_id != current_user.id
    ):
        raise HTTPException(
            status_code=403,
            detail="You can only edit assigned leads",
        )


# ==========================================
# CREATE LEAD
# ==========================================

@router.post(
    "",
    response_model=LeadResponse,
    status_code=201,
)
def create_lead(
    data: LeadCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(*SALES_ROLES)
    ),
):

    role_name = get_role_name(
        db,
        current_user,
    )

    owner_id = current_user.id

    if data.owner_id is not None:

        if role_name in MANAGER_ROLES:

            owner_id = data.owner_id

        elif data.owner_id != current_user.id:

            raise HTTPException(
                status_code=403,
                detail=(
                    "You cannot assign leads "
                    "to other employees"
                ),
            )

    return lead_service.create_lead(
        db=db,
        data=data,
        owner_id=owner_id,
    )


# ==========================================
# LIST LEADS
# ==========================================

@router.get(
    "",
    response_model=LeadListResponse,
)
def list_leads(
    search: str | None = Query(
        default=None,
        max_length=200,
    ),
    status: LeadStatus | None = None,
    priority: LeadPriority | None = None,
    source: LeadSource | None = None,
    country: str | None = Query(
        default=None,
        max_length=100,
    ),
    owner_id: int | None = Query(
        default=None,
        gt=0,
    ),
    page: int = Query(
        default=1,
        ge=1,
    ),
    page_size: int = Query(
        default=20,
        ge=1,
        le=100,
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    ),
):

    return lead_service.list_leads(
        db=db,
        search=search,
        status=status,
        priority=priority,
        source=source,
        country=country,
        owner_id=owner_id,
        page=page,
        page_size=page_size,
    )


# ==========================================
# LEAD STATISTICS
# ==========================================

@router.get(
    "/stats",
    response_model=LeadStats,
)
def lead_statistics(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    ),
):

    return lead_service.get_lead_stats(db)


# ==========================================
# GET SINGLE LEAD
# ==========================================

@router.get(
    "/{lead_id}",
    response_model=LeadResponse,
)
def get_lead(
    lead_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    ),
):

    return lead_service.get_lead(
        db,
        lead_id,
    )


# ==========================================
# UPDATE LEAD
# ==========================================

@router.patch(
    "/{lead_id}",
    response_model=LeadResponse,
)
def update_lead(
    lead_id: int,
    data: LeadUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(*SALES_ROLES)
    ),
):

    lead = lead_service.get_lead(
        db,
        lead_id,
        for_update=True,
    )

    role_name = get_role_name(
        db,
        current_user,
    )

    check_edit_permission(
        lead,
        current_user,
        role_name,
    )

    if (
        "owner_id" in data.model_fields_set
        and role_name not in MANAGER_ROLES
    ):
        raise HTTPException(
            status_code=403,
            detail="Only managers can change lead ownership",
        )

    return lead_service.update_lead(
        db,
        lead,
        data,
    )


# ==========================================
# UPDATE LEAD STATUS
# ==========================================

@router.patch(
    "/{lead_id}/status",
    response_model=LeadResponse,
)
def update_lead_status(
    lead_id: int,
    data: LeadStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(*SALES_ROLES)
    ),
):

    lead = lead_service.get_lead(
        db,
        lead_id,
        for_update=True,
    )

    role_name = get_role_name(
        db,
        current_user,
    )

    check_edit_permission(
        lead,
        current_user,
        role_name,
    )

    return lead_service.update_lead_status(
        db=db,
        lead=lead,
        new_status=data.status,
        is_manager=(
            role_name in MANAGER_ROLES
        ),
    )