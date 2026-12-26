
from datetime import date
from decimal import Decimal, ROUND_HALF_UP

from fastapi import HTTPException
from sqlalchemy import select, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.opportunity import Opportunity
from app.models.lead import Lead
from app.models.user import User
from app.models.role import Role

from app.schemas.opportunity import (
    OpportunityCreate,
    OpportunityUpdate,
    OpportunityStageUpdate,
    OpportunityStage,
    OpportunityCurrency,
    OpportunityStats,
    OpportunityCurrencyStats,
    STAGE_PROBABILITIES,
)


# ==========================================
# ROLE CONFIGURATION
# ==========================================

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
# SALES STAGE CONFIGURATION
# ==========================================

OPEN_STAGES = (
    "discovery",
    "proposal",
    "negotiation",
)

CLOSED_STAGES = (
    "closed_won",
    "closed_lost",
)

ALLOWED_TRANSITIONS = {
    "discovery": {
        "proposal",
        "closed_lost",
    },
    "proposal": {
        "discovery",
        "negotiation",
        "closed_lost",
    },
    "negotiation": {
        "proposal",
        "closed_won",
        "closed_lost",
    },
    "closed_won": set(),
    "closed_lost": set(),
}


# ==========================================
# GET EMPLOYEE ROLE
# ==========================================

def get_role_name(
    db: Session,
    user: User,
) -> str:

    if not user.is_active:

        raise HTTPException(
            status_code=403,
            detail="Employee account is inactive",
        )

    role = db.get(Role, user.role_id)

    if role is None:

        raise HTTPException(
            status_code=403,
            detail="Employee has no assigned role",
        )

    return role.name


# ==========================================
# VALIDATE OPPORTUNITY OWNER
# ==========================================

def validate_owner(
    db: Session,
    owner_id: int,
) -> User:

    owner = db.get(User, owner_id)

    if owner is None or not owner.is_active:

        raise HTTPException(
            status_code=400,
            detail="Invalid or inactive opportunity owner",
        )

    role = db.get(Role, owner.role_id)

    if role is None or role.name not in SALES_ROLES:

        raise HTTPException(
            status_code=400,
            detail=(
                "Opportunity owner must belong "
                "to the sales team"
            ),
        )

    return owner


# ==========================================
# CHECK WRITE PERMISSION
# ==========================================

def check_write_permission(
    db: Session,
    opportunity: Opportunity,
    current_user: User,
) -> str:

    role_name = get_role_name(db, current_user)

    if role_name in MANAGER_ROLES:

        return role_name

    if (
        role_name == "Sales Executive"
        and opportunity.owner_id == current_user.id
    ):

        return role_name

    raise HTTPException(
        status_code=403,
        detail=(
            "You do not have permission "
            "to modify this opportunity"
        ),
    )


# ==========================================
# TRANSACTION HANDLING
# ==========================================

def commit_opportunity(
    db: Session,
    opportunity: Opportunity,
) -> Opportunity:

    try:

        db.commit()

    except IntegrityError as error:

        db.rollback()

        diagnostic = getattr(
            error.orig,
            "diag",
            None,
        )

        constraint_name = getattr(
            diagnostic,
            "constraint_name",
            None,
        )

        if (
            constraint_name
            == "uq_opportunities_one_open_per_lead"
        ):

            raise HTTPException(
                status_code=409,
                detail=(
                    "This lead already has "
                    "an open opportunity"
                ),
            ) from error

        raise HTTPException(
            status_code=409,
            detail=(
                "Opportunity operation violates "
                "a database integrity rule"
            ),
        ) from error

    except Exception:

        db.rollback()

        raise

    db.refresh(opportunity)

    return opportunity


# ==========================================
# CREATE OPPORTUNITY
# ==========================================

def create_opportunity(
    db: Session,
    data: OpportunityCreate,
    current_user: User,
) -> Opportunity:

    role_name = get_role_name(db, current_user)

    if role_name not in SALES_ROLES:

        raise HTTPException(
            status_code=403,
            detail="Insufficient permissions",
        )

    lead = db.scalar(
        select(Lead)
        .where(Lead.id == data.lead_id)
        .with_for_update()
    )

    if lead is None:

        raise HTTPException(
            status_code=404,
            detail="Lead not found",
        )

    if (
        role_name == "Sales Executive"
        and lead.owner_id != current_user.id
    ):

        raise HTTPException(
            status_code=403,
            detail=(
                "You can only create opportunities "
                "for your assigned leads"
            ),
        )

    if lead.status != "qualified":

        raise HTTPException(
            status_code=409,
            detail=(
                "Only qualified leads can "
                "generate opportunities"
            ),
        )

    existing_opportunity = db.scalar(
        select(Opportunity.id)
        .where(
            Opportunity.lead_id == lead.id,
            Opportunity.stage.in_((*OPEN_STAGES, "closed_won")),
        )
        .limit(1)
    )

    if existing_opportunity is not None:

        raise HTTPException(
            status_code=409,
            detail=(
                "This lead has an open deal or a win awaiting conversion"
            ),
        )

    # By default, inherit the lead owner.

    owner_id = (
        data.owner_id
        if data.owner_id is not None
        else lead.owner_id
    )

    if (
        role_name == "Sales Executive"
        and owner_id != current_user.id
    ):

        raise HTTPException(
            status_code=403,
            detail=(
                "Sales Executives cannot assign "
                "opportunities to other employees"
            ),
        )

    validate_owner(db, owner_id)

    opportunity = Opportunity(
        lead_id=lead.id,
        owner_id=owner_id,
        title=data.title,
        description=data.description,
        estimated_value=data.estimated_value,
        currency=data.currency.value,
        expected_close_date=data.expected_close_date,
        notes=data.notes,
        stage=OpportunityStage.DISCOVERY.value,
        probability=STAGE_PROBABILITIES[
            OpportunityStage.DISCOVERY
        ],
        actual_close_date=None,
        loss_reason=None,
    )

    db.add(opportunity)

    return commit_opportunity(
        db,
        opportunity,
    )


# ==========================================
# GET OPPORTUNITY BY ID
# ==========================================

def get_opportunity(
    db: Session,
    opportunity_id: int,
    for_update: bool = False,
) -> Opportunity:

    statement = select(Opportunity).where(
        Opportunity.id == opportunity_id
    )

    if for_update:

        statement = statement.with_for_update()

    opportunity = db.scalar(statement)

    if opportunity is None:

        raise HTTPException(
            status_code=404,
            detail="Opportunity not found",
        )

    return opportunity


# ==========================================
# LIST OPPORTUNITIES
# ==========================================

def list_opportunities(
    db: Session,
    search: str | None = None,
    stage: OpportunityStage | None = None,
    currency: OpportunityCurrency | None = None,
    owner_id: int | None = None,
    lead_id: int | None = None,
    page: int = 1,
    page_size: int = 20,
) -> dict:

    conditions = []

    if search and search.strip():

        keyword = search.strip()

        conditions.append(
            or_(
                Opportunity.title.icontains(
                    keyword,
                    autoescape=True,
                ),
                Lead.company_name.icontains(
                    keyword,
                    autoescape=True,
                ),
            )
        )

    if stage is not None:

        conditions.append(
            Opportunity.stage == stage.value
        )

    if currency is not None:

        conditions.append(
            Opportunity.currency == currency.value
        )

    if owner_id is not None:

        conditions.append(
            Opportunity.owner_id == owner_id
        )

    if lead_id is not None:

        conditions.append(
            Opportunity.lead_id == lead_id
        )

    count_statement = (
        select(func.count(Opportunity.id))
        .join(
            Lead,
            Opportunity.lead_id == Lead.id,
        )
        .where(*conditions)
    )

    total = db.scalar(count_statement) or 0

    statement = (
        select(Opportunity)
        .join(
            Lead,
            Opportunity.lead_id == Lead.id,
        )
        .where(*conditions)
        .order_by(
            Opportunity.created_at.desc(),
            Opportunity.id.desc(),
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
    )

    opportunities = db.scalars(statement).all()

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "opportunities": opportunities,
    }


# ==========================================
# UPDATE OPPORTUNITY
# ==========================================

def update_opportunity(
    db: Session,
    opportunity_id: int,
    data: OpportunityUpdate,
    current_user: User,
) -> Opportunity:

    opportunity = get_opportunity(
        db,
        opportunity_id,
        for_update=True,
    )

    role_name = check_write_permission(
        db,
        opportunity,
        current_user,
    )

    if opportunity.stage in CLOSED_STAGES:

        raise HTTPException(
            status_code=409,
            detail="Closed opportunities cannot be edited",
        )

    updates = data.model_dump(
        exclude_unset=True,
    )

    if "owner_id" in updates:

        if role_name not in MANAGER_ROLES:

            raise HTTPException(
                status_code=403,
                detail=(
                    "Only managers can change "
                    "opportunity ownership"
                ),
            )

        validate_owner(
            db,
            updates["owner_id"],
        )

    if "currency" in updates:

        updates["currency"] = (
            updates["currency"].value
        )

    for field_name, value in updates.items():

        setattr(
            opportunity,
            field_name,
            value,
        )

    return commit_opportunity(
        db,
        opportunity,
    )


# ==========================================
# VALIDATE STAGE TRANSITION
# ==========================================

def validate_stage_transition(
    current_stage: str,
    target_stage: str,
) -> None:

    if current_stage in CLOSED_STAGES:

        raise HTTPException(
            status_code=409,
            detail=(
                "Closed opportunities "
                "cannot change stage"
            ),
        )

    if current_stage == target_stage:

        return

    allowed_stages = ALLOWED_TRANSITIONS.get(
        current_stage,
        set(),
    )

    if target_stage not in allowed_stages:

        raise HTTPException(
            status_code=409,
            detail=(
                f"Cannot change opportunity stage "
                f"from {current_stage} "
                f"to {target_stage}"
            ),
        )


# ==========================================
# UPDATE OPPORTUNITY STAGE
# ==========================================

def update_opportunity_stage(
    db: Session,
    opportunity_id: int,
    data: OpportunityStageUpdate,
    current_user: User,
) -> Opportunity:

    opportunity = get_opportunity(
        db,
        opportunity_id,
        for_update=True,
    )

    check_write_permission(
        db,
        opportunity,
        current_user,
    )

    current_stage = opportunity.stage
    target_stage = data.stage.value

    validate_stage_transition(
        current_stage,
        target_stage,
    )

    if current_stage == target_stage:

        return opportunity

    if target_stage == "closed_won":
        lead = db.get(Lead, opportunity.lead_id, with_for_update=True)
        if lead.status != "qualified" or lead.converted_account_id is not None:
            raise HTTPException(409, "A qualified, unconverted lead is required")
    opportunity.stage = target_stage

    opportunity.probability = (
        STAGE_PROBABILITIES[data.stage]
    )

    if target_stage in CLOSED_STAGES:

        opportunity.actual_close_date = date.today()

    else:

        opportunity.actual_close_date = None

    if target_stage == "closed_lost":

        opportunity.loss_reason = data.loss_reason

    else:

        opportunity.loss_reason = None

    return commit_opportunity(
        db,
        opportunity,
    )


# ==========================================
# MONEY ROUNDING
# ==========================================

def round_money(
    amount: Decimal,
) -> Decimal:

    return amount.quantize(
        Decimal("0.01"),
        rounding=ROUND_HALF_UP,
    )


# ==========================================
# OPPORTUNITY STATISTICS
# ==========================================

def get_opportunity_stats(
    db: Session,
) -> OpportunityStats:

    statement = (
        select(
            Opportunity.stage,
            Opportunity.currency,
            func.count(Opportunity.id),
            func.sum(Opportunity.estimated_value),
        )
        .group_by(
            Opportunity.stage,
            Opportunity.currency,
        )
    )

    rows = db.execute(statement).all()

    stage_counts = {
        stage.value: 0
        for stage in OpportunityStage
    }

    currency_totals = {}

    for stage, currency, count, amount in rows:

        stage_counts[stage] += count

        amount = (
            amount
            if amount is not None
            else Decimal("0.00")
        )

        if currency not in currency_totals:

            currency_totals[currency] = {
                "total_pipeline_value": Decimal("0.00"),
                "weighted_pipeline_value": Decimal("0.00"),
                "closed_won_value": Decimal("0.00"),
                "closed_lost_value": Decimal("0.00"),
            }

        totals = currency_totals[currency]

        if stage in OPEN_STAGES:

            totals["total_pipeline_value"] += amount

            probability = STAGE_PROBABILITIES[
                OpportunityStage(stage)
            ]

            totals["weighted_pipeline_value"] += (
                amount
                * Decimal(probability)
                / Decimal("100")
            )

        elif stage == "closed_won":

            totals["closed_won_value"] += amount

        elif stage == "closed_lost":

            totals["closed_lost_value"] += amount

    total_opportunities = sum(
        stage_counts.values()
    )

    open_opportunities = sum(
        stage_counts[stage]
        for stage in OPEN_STAGES
    )

    won = stage_counts["closed_won"]
    lost = stage_counts["closed_lost"]

    closed_opportunities = won + lost

    win_rate = (
        round(
            won / closed_opportunities * 100,
            2,
        )
        if closed_opportunities > 0
        else 0.0
    )

    revenue_by_currency = []

    for currency, totals in sorted(
        currency_totals.items()
    ):

        revenue_by_currency.append(
            OpportunityCurrencyStats(
                currency=OpportunityCurrency(currency),
                total_pipeline_value=round_money(
                    totals["total_pipeline_value"]
                ),
                weighted_pipeline_value=round_money(
                    totals["weighted_pipeline_value"]
                ),
                closed_won_value=round_money(
                    totals["closed_won_value"]
                ),
                closed_lost_value=round_money(
                    totals["closed_lost_value"]
                ),
            )
        )

    return OpportunityStats(
        total_opportunities=total_opportunities,
        discovery=stage_counts["discovery"],
        proposal=stage_counts["proposal"],
        negotiation=stage_counts["negotiation"],
        closed_won=won,
        closed_lost=lost,
        open_opportunities=open_opportunities,
        win_rate=win_rate,
        revenue_by_currency=revenue_by_currency,
    )
