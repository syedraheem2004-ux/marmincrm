
from fastapi import (
    APIRouter,
    Depends,
    Query,
    Path,
    status,
)

from sqlalchemy.orm import Session

from app.database.connection import get_db

from app.dependencies.auth import (
    get_current_user,
    require_roles,
)

from app.models.user import User

from app.schemas.opportunity import (
    OpportunityCreate,
    OpportunityUpdate,
    OpportunityStageUpdate,
    OpportunityResponse,
    OpportunityListResponse,
    OpportunityStats,
    OpportunityStage,
    OpportunityCurrency,
)

from app.services.opportunity_service import (
    SALES_ROLES,
    create_opportunity,
    get_opportunity,
    list_opportunities,
    update_opportunity,
    update_opportunity_stage,
    get_opportunity_stats,
)


# ==========================================
# ROUTER CONFIGURATION
# ==========================================

router = APIRouter(
    prefix="/api/v1/opportunities",
    tags=["Sales Opportunities"],
)


# ==========================================
# CREATE OPPORTUNITY
# ==========================================

@router.post(
    "",
    response_model=OpportunityResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Opportunity",
)
def create_opportunity_endpoint(
    data: OpportunityCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(*SALES_ROLES)
    ),
):
    """
    Create a sales opportunity from a qualified lead.

    Super Admin and Sales Manager can create
    opportunities for any qualified lead.

    Sales Executives can create opportunities
    only for their assigned qualified leads.

    New opportunities begin in discovery
    with a probability of 10%.
    """

    return create_opportunity(
        db=db,
        data=data,
        current_user=current_user,
    )


# ==========================================
# LIST OPPORTUNITIES
# ==========================================

@router.get(
    "",
    response_model=OpportunityListResponse,
    summary="List Opportunities",
)
def list_opportunities_endpoint(
    search: str | None = Query(
        default=None,
        max_length=200,
        description="Search by title or company name",
    ),
    stage: OpportunityStage | None = Query(
        default=None,
        description="Filter by sales stage",
    ),
    currency: OpportunityCurrency | None = Query(
        default=None,
        description="Filter by currency",
    ),
    owner_id: int | None = Query(
        default=None,
        gt=0,
        description="Filter by assigned employee",
    ),
    lead_id: int | None = Query(
        default=None,
        gt=0,
        description="Filter by associated lead",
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
    """
    Retrieve a paginated list of opportunities.

    All authenticated active employees
    can view opportunity records.
    """

    return list_opportunities(
        db=db,
        search=search,
        stage=stage,
        currency=currency,
        owner_id=owner_id,
        lead_id=lead_id,
        page=page,
        page_size=page_size,
    )


# ==========================================
# OPPORTUNITY STATISTICS
# ==========================================

@router.get(
    "/stats",
    response_model=OpportunityStats,
    summary="Opportunity Statistics",
)
def opportunity_stats_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    ),
):
    """
    Return sales pipeline statistics.

    Revenue forecasts are grouped by currency.
    Closed opportunities are excluded from
    the open pipeline forecast.
    """

    return get_opportunity_stats(db)


# ==========================================
# GET OPPORTUNITY BY ID
# ==========================================

@router.get(
    "/{opportunity_id}",
    response_model=OpportunityResponse,
    summary="Get Opportunity",
)
def get_opportunity_endpoint(
    opportunity_id: int = Path(
        ...,
        gt=0,
        description="Unique opportunity ID",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    ),
):
    """
    Retrieve a single opportunity.

    Returns 404 if the opportunity
    does not exist.
    """

    return get_opportunity(
        db=db,
        opportunity_id=opportunity_id,
    )


# ==========================================
# UPDATE OPPORTUNITY
# ==========================================

@router.patch(
    "/{opportunity_id}",
    response_model=OpportunityResponse,
    summary="Update Opportunity",
)
def update_opportunity_endpoint(
    data: OpportunityUpdate,
    opportunity_id: int = Path(
        ...,
        gt=0,
        description="Unique opportunity ID",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(*SALES_ROLES)
    ),
):
    """
    Update an existing open opportunity.

    Managers can update all open opportunities.

    Sales Executives can update only
    their assigned open opportunities.

    Only managers can change ownership.

    Closed opportunities cannot be edited.
    """

    return update_opportunity(
        db=db,
        opportunity_id=opportunity_id,
        data=data,
        current_user=current_user,
    )


# ==========================================
# UPDATE OPPORTUNITY STAGE
# ==========================================

@router.patch(
    "/{opportunity_id}/stage",
    response_model=OpportunityResponse,
    summary="Update Sales Stage",
)
def update_opportunity_stage_endpoint(
    data: OpportunityStageUpdate,
    opportunity_id: int = Path(
        ...,
        gt=0,
        description="Unique opportunity ID",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(*SALES_ROLES)
    ),
):
    """
    Change the sales stage of an opportunity.

    Valid stage transitions are enforced
    by the service layer.

    Probability is calculated automatically.

    Closing a deal records its actual
    closing date.

    Closed Lost requires a loss reason.

    Closed opportunities cannot be reopened.
    """

    return update_opportunity_stage(
        db=db,
        opportunity_id=opportunity_id,
        data=data,
        current_user=current_user,
    )
