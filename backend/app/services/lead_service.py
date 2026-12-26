from fastapi import HTTPException

from sqlalchemy import select, func, or_
from sqlalchemy.orm import Session

from app.models.lead import Lead
from app.models.user import User
from app.models.opportunity import Opportunity
from app.models.role import Role

from app.schemas.lead import (
    LeadCreate,
    LeadUpdate,
    LeadStatus,
    LeadPriority,
    LeadSource,
)


# ==========================================
# BUSINESS RULES
# ==========================================

SALES_OWNER_ROLES = (
    "Super Admin",
    "Sales Manager",
    "Sales Executive",
)

ALLOWED_TRANSITIONS = {
    "new": {
        "contacted",
        "unqualified",
    },
    "contacted": {
        "qualified",
        "unqualified",
    },
    "qualified": {
        "contacted",
        "unqualified",
    },
    "unqualified": {
        "contacted",
    },
    "converted": set(),
}


# ==========================================
# VALIDATE LEAD OWNER
# ==========================================

def validate_owner(
    db: Session,
    owner_id: int,
):

    owner = db.get(User, owner_id)

    if owner is None or not owner.is_active:
        raise HTTPException(
            status_code=400,
            detail="Invalid or inactive lead owner",
        )

    role = db.get(Role, owner.role_id)

    if (
        role is None
        or role.name not in SALES_OWNER_ROLES
    ):
        raise HTTPException(
            status_code=400,
            detail="Lead owner must belong to the sales team",
        )

    return owner


# ==========================================
# CREATE LEAD
# ==========================================

def create_lead(
    db: Session,
    data: LeadCreate,
    owner_id: int,
):

    validate_owner(db, owner_id)

    lead = Lead(
        company_name=data.company_name,
        contact_name=data.contact_name,
        email=data.email,
        phone=data.phone,
        country=data.country,
        industry=data.industry,
        erp_system=data.erp_system,
        source=data.source.value,
        status=LeadStatus.NEW.value,
        priority=data.priority.value,
        notes=data.notes,
        owner_id=owner_id,
        converted_account_id=None,
    )

    db.add(lead)

    db.commit()

    db.refresh(lead)

    return lead


# ==========================================
# GET SINGLE LEAD
# ==========================================

def get_lead(
    db: Session,
    lead_id: int,
    for_update: bool = False,
):

    statement = select(Lead).where(
        Lead.id == lead_id
    )

    if for_update:
        statement = statement.with_for_update()

    lead = db.scalar(statement)

    if lead is None:
        raise HTTPException(
            status_code=404,
            detail="Lead not found",
        )

    return lead


# ==========================================
# LIST LEADS
# ==========================================

def list_leads(
    db: Session,
    search: str | None = None,
    status: LeadStatus | None = None,
    priority: LeadPriority | None = None,
    source: LeadSource | None = None,
    country: str | None = None,
    owner_id: int | None = None,
    page: int = 1,
    page_size: int = 20,
):

    filters = []

    if search and search.strip():

        keyword = search.strip()

        filters.append(
            or_(
                Lead.company_name.icontains(
                    keyword,
                    autoescape=True,
                ),
                Lead.contact_name.icontains(
                    keyword,
                    autoescape=True,
                ),
                Lead.email.icontains(
                    keyword,
                    autoescape=True,
                ),
            )
        )

    if status is not None:
        filters.append(
            Lead.status == status.value
        )

    if priority is not None:
        filters.append(
            Lead.priority == priority.value
        )

    if source is not None:
        filters.append(
            Lead.source == source.value
        )

    if country and country.strip():
        filters.append(
            Lead.country.icontains(
                country.strip(),
                autoescape=True,
            )
        )

    if owner_id is not None:
        filters.append(
            Lead.owner_id == owner_id
        )

    total = db.scalar(
        select(func.count(Lead.id))
        .where(*filters)
    ) or 0

    statement = (
        select(Lead)
        .where(*filters)
        .order_by(
            Lead.created_at.desc(),
            Lead.id.desc(),
        )
        .offset(
            (page - 1) * page_size
        )
        .limit(page_size)
    )

    leads = db.scalars(statement).all()

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "leads": leads,
    }


# ==========================================
# UPDATE LEAD INFORMATION
# ==========================================

def update_lead(
    db: Session,
    lead: Lead,
    data: LeadUpdate,
):

    if lead.status == LeadStatus.CONVERTED.value:
        raise HTTPException(
            status_code=409,
            detail="Converted leads cannot be edited",
        )

    updates = data.model_dump(
        exclude_unset=True,
        mode="json",
    )

    if "owner_id" in updates:
        validate_owner(
            db,
            updates["owner_id"],
        )

    for field, value in updates.items():
        setattr(
            lead,
            field,
            value,
        )

    db.commit()

    db.refresh(lead)

    return lead


# ==========================================
# UPDATE LEAD STATUS
# ==========================================

def update_lead_status(
    db: Session,
    lead: Lead,
    new_status: LeadStatus,
    is_manager: bool = False,
):

    current_status = lead.status

    target_status = new_status.value

    if current_status == LeadStatus.CONVERTED.value:
        raise HTTPException(
            status_code=409,
            detail="Converted leads cannot change status",
        )

    if target_status == LeadStatus.CONVERTED.value:
        raise HTTPException(
            status_code=400,
            detail="Close an opportunity as won to convert this lead",
        )

    if current_status == target_status:
        return lead

    allowed_statuses = ALLOWED_TRANSITIONS.get(
        current_status,
        set(),
    )

    if target_status not in allowed_statuses:
        raise HTTPException(
            status_code=409,
            detail=(
                f"Cannot change lead status from "
                f"{current_status} to {target_status}"
            ),
        )

    if (
        current_status == "unqualified"
        and target_status == "contacted"
        and not is_manager
    ):
        raise HTTPException(
            status_code=403,
            detail="Only managers can reopen unqualified leads",
        )

    if current_status == "qualified" and db.scalar(
        select(Opportunity.id).where(Opportunity.lead_id == lead.id,
                                     Opportunity.stage.in_(("discovery", "proposal", "negotiation", "closed_won")))
    ):
        raise HTTPException(409, "Resolve the open deal or convert the winning deal first")

    lead.status = target_status

    db.commit()

    db.refresh(lead)

    return lead


# ==========================================
# LEAD DASHBOARD STATISTICS
# ==========================================

def get_lead_stats(db: Session):

    rows = db.execute(
        select(
            Lead.status,
            Lead.priority,
            func.count(Lead.id),
        ).group_by(
            Lead.status,
            Lead.priority,
        )
    ).all()

    counts = {
        "new": 0,
        "contacted": 0,
        "qualified": 0,
        "unqualified": 0,
        "converted": 0,
    }

    total = 0

    high_priority = 0

    for status, priority, count in rows:

        total += count

        counts[status] = (
            counts.get(status, 0) + count
        )

        if priority == "high":
            high_priority += count

    converted = counts.get("converted", 0)

    conversion_rate = (
        round((converted / total) * 100, 2)
        if total > 0
        else 0.0
    )

    return {
        "total_leads": total,
        "new": counts["new"],
        "contacted": counts["contacted"],
        "qualified": counts["qualified"],
        "unqualified": counts["unqualified"],
        "converted": converted,
        "high_priority": high_priority,
        "conversion_rate": conversion_rate,
    }