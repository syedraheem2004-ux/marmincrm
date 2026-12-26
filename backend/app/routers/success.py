"""Customer portfolio, controlled conversion and relationship history."""

from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from app.database.connection import get_db
from app.dependencies.auth import get_current_user
from app.models import Account, Lead, Opportunity, Role, User
from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

router = APIRouter(prefix="/api/v1", tags=["Customer success"])
DB = Annotated[Session, Depends(get_db)]
Employee = Annotated[User, Depends(get_current_user)]
MANAGERS = ("Super Admin", "Sales Manager")
SALES = (*MANAGERS, "Sales Executive")
REPORTS = (*MANAGERS, "Management")


def rows(db, sql, **params):
    return db.execute(text(sql), params).mappings().all()


def role(db, user):
    return db.get(Role, user.role_id).name


def require(ok, detail="Insufficient permissions", status=403):
    if not ok:
        raise HTTPException(status, detail)


def owns(db, user, record):
    name = role(db, user)
    return name in MANAGERS or (
        name in ("Account Manager", "Sales Executive") and record.owner_id == user.id
    )


def customer(db, user, key, write=False):
    account = db.get(Account, key, with_for_update=write)
    require(account, "Account not found", 404)
    require(owns(db, user, account) or (not write and role(db, user) == "Management"))
    require(not write or account.status != "inactive", "Archived account", 409)
    return account


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Conversion(Input):
    account_id: int | None = Field(None, gt=0)


@router.post("/opportunities/{deal_id}/convert")
def convert(deal_id: int, data: Conversion, db: DB, user: Employee):
    deal = db.get(Opportunity, deal_id, with_for_update=True)
    require(deal, "Deal not found", 404)
    require(role(db, user) in SALES and owns(db, user, deal))
    lead = db.get(Lead, deal.lead_id, with_for_update=True)
    require(
        deal.stage == "closed_won"
        and lead.status == "qualified"
        and not lead.converted_account_id,
        "Expected an unconverted won deal",
        409,
    )
    require(
        not db.scalar(
            select(Opportunity.id).where(
                Opportunity.lead_id == lead.id,
                Opportunity.stage.in_(("discovery", "proposal", "negotiation")),
            )
        ),
        "Close remaining open deals before conversion",
        409,
    )
    source = db.scalar(
        text("SELECT account_id FROM subscription_signals WHERE deal_id=:id"),
        {"id": deal_id},
    )
    require(
        not source or data.account_id == source,
        "A renewal or expansion must link to its original customer",
        409,
    )
    if data.account_id:
        account = customer(db, user, data.account_id, True)
    else:
        # Serialize concurrent wins with the same normalized company and country.
        key = lead.company_name.strip().lower() + "|" + lead.country.strip().lower()
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": key})
        duplicate = db.scalar(
            select(Account.id).where(
                func.lower(func.trim(Account.company_name))
                == lead.company_name.strip().lower(),
                func.lower(func.trim(Account.country)) == lead.country.strip().lower(),
                Account.status != "inactive",
            )
        )
        require(
            not duplicate,
            "Matching company found. Link it or contact your manager.",
            409,
        )
        account = Account(
            company_name=lead.company_name,
            country=lead.country,
            industry=lead.industry,
            erp_system=lead.erp_system,
            owner_id=deal.owner_id,
        )
        db.add(account)
        db.flush()
    lead.converted_account_id, lead.status = account.id, "converted"
    if lead.email or lead.phone or lead.contact_name:
        db.execute(
            text("""INSERT INTO contacts(account_id,name,email,phone)
            VALUES(:a,:name,:email,:phone) ON CONFLICT DO NOTHING"""),
            dict(
                a=account.id,
                name=(lead.contact_name or lead.company_name)[:150],
                email=lead.email,
                phone=lead.phone,
            ),
        )
    db.execute(
        text("""INSERT INTO interactions(account_id,author,kind,note,done)
        VALUES(:a,:u,'Conversion',:note,true)"""),
        dict(a=account.id, u=user.id, note=f"Won deal #{deal.id} · {deal.title}"),
    )
    db.commit()
    return {"account_id": account.id}


@router.get("/eligible-leads")
def eligible(db: DB, user: Employee):
    name = role(db, user)
    require(name in SALES)
    return list(
        db.scalars(
            select(Lead.id).where(
                Lead.status == "qualified",
                True if name in MANAGERS else Lead.owner_id == user.id,
                ~select(Opportunity.id)
                .where(
                    Opportunity.lead_id == Lead.id, Opportunity.stage != "closed_lost"
                )
                .exists(),
            )
        )
    )


@router.get("/portfolio")
def portfolio(db: DB, user: Employee):
    name = role(db, user)
    scope = dict(uid=user.id, wide=name in REPORTS)
    accounts = rows(
        db,
        """SELECT a.id,a.company_name,a.country,a.owner_id,a.status,a.industry,a.erp_system,a.website,
        s.plan,s.renewal,s.health,s.amount,s.currency FROM accounts a
        LEFT JOIN subscriptions s ON s.account_id=a.id WHERE (:wide OR owner_id=:uid)
        AND status!='inactive' ORDER BY company_name,id""",
        **scope,
    )
    leads = (
        rows(
            db,
            """SELECT id,company_name,owner_id,status,
        (CASE WHEN email IS NOT NULL THEN 15 ELSE 0 END +
         CASE WHEN phone IS NOT NULL THEN 10 ELSE 0 END +
         CASE WHEN erp_system IS NOT NULL THEN 10 ELSE 0 END +
         CASE priority WHEN 'high' THEN 25 WHEN 'medium' THEN 15 ELSE 5 END +
         CASE status WHEN 'qualified' THEN 40 WHEN 'contacted' THEN 20 ELSE 0 END) score
        FROM leads WHERE (:wide OR owner_id=:uid) AND status NOT IN ('converted','unqualified')
        ORDER BY score DESC,id""",
            **scope,
        )
        if name in (*SALES, "Management")
        else []
    )
    wins = (
        rows(
            db,
            """SELECT o.id,o.title,l.company_name,l.country,f.account_id source_account FROM opportunities o LEFT JOIN subscription_signals f ON f.deal_id=o.id
        JOIN leads l ON l.id=o.lead_id WHERE o.stage='closed_won' AND l.status='qualified'
        AND (:wide OR o.owner_id=:uid) ORDER BY o.id""",
            **scope,
        )
        if name in SALES
        else []
    )
    managers = (
        rows(
            db,
            """SELECT u.id,u.full_name,r.name FROM users u JOIN roles r ON r.id=u.role_id
        WHERE u.is_active AND r.name IN ('Super Admin','Account Manager','Sales Manager','Sales Executive')
        ORDER BY u.full_name""",
        )
        if name in MANAGERS
        else []
    )
    return dict(accounts=accounts, leads=leads, wins=wins, managers=managers)


class Contact(Input):
    name: str = Field(min_length=1, max_length=150)
    email: EmailStr | None = None
    phone: str = Field("", max_length=50)
    position: str = Field("", max_length=100)


@router.post("/portfolio/{key}/contacts")
def contact(key: int, data: Contact, db: DB, user: Employee):
    customer(db, user, key, True)
    require(data.email or data.phone, "Email or phone required", 422)
    result = rows(
        db,
        """INSERT INTO contacts(account_id,name,email,phone,position)
        VALUES(:a,:name,:email,:phone,:position) ON CONFLICT DO NOTHING RETURNING id""",
        a=key,
        **data.model_dump(),
    )
    require(result, "Contact already exists", 409)
    db.commit()
    return result[0]


class Plan(Input):
    plan: str = Field(min_length=1, max_length=120)
    renewal: date
    amount: Decimal = Field(ge=0, max_digits=15, decimal_places=2)
    currency: Literal["USD", "AED", "SAR", "INR", "GBP", "EUR"]
    health: Literal["Healthy", "Watch", "At risk"]


@router.put("/portfolio/{key}/subscription")
def subscription(key: int, data: Plan, db: DB, user: Employee):
    customer(db, user, key, True)
    require(role(db, user) in (*MANAGERS, "Account Manager"))
    contract = db.execute(
        text("""SELECT p.name,e.period_start FROM entitlements e JOIN service_plans p
        ON p.id=e.plan_id WHERE e.account_id=:k"""),
        {"k": key},
    ).first()
    if contract:
        require(
            contract.name == data.plan and contract.period_start < data.renewal,
            "Change plan or term in Customer Operations / Billing",
            409,
        )
    db.execute(
        text("""INSERT INTO subscriptions(account_id,plan,renewal,amount,currency,health)
        VALUES(:a,:plan,:renewal,:amount,:currency,:health)
        ON CONFLICT(account_id) DO UPDATE SET plan=:plan, renewal=:renewal,
        amount=:amount,currency=:currency,health=:health,updated_at=now()"""),
        dict(a=key, **data.model_dump()),
    )
    db.execute(
        text("""INSERT INTO interactions(account_id,author,kind,note,done)
        VALUES(:a,:u,'Subscription',:note,true)"""),
        dict(
            a=key,
            u=user.id,
            note=f"{data.plan} · {data.currency} {data.amount} · renew {data.renewal} · {data.health}",
        ),
    )
    if contract:
        from app.services.signals import evaluate

        evaluate(db, key, user)
    db.commit()
    return data


Subject = Literal["account", "lead"]


def access(db, user, subject, key, write=False):
    if subject == "account":
        return customer(db, user, key, write)
    lead = db.get(Lead, key)
    require(lead, "Lead not found", 404)
    require(
        (role(db, user) in SALES and owns(db, user, lead))
        or (not write and role(db, user) == "Management")
    )
    require(
        not write or lead.status != "converted", "Use customer history instead", 409
    )
    return lead


@router.get("/history/{subject}/{key}")
def history(subject: Subject, key: int, db: DB, user: Employee):
    access(db, user, subject, key)
    contacts = (
        rows(db, "SELECT * FROM contacts WHERE account_id=:k ORDER BY id", k=key)
        if subject == "account"
        else []
    )
    condition = (
        "i.lead_id=:k"
        if subject == "lead"
        else (
            "(i.account_id=:k OR i.lead_id IN (SELECT id FROM leads WHERE converted_account_id=:k))"
        )
    )
    events = rows(
        db,
        f"""SELECT i.*,u.full_name FROM interactions i JOIN users u ON u.id=i.author
        WHERE {condition} ORDER BY i.id DESC""",
        k=key,
    )
    deals = (
        rows(
            db,
            """SELECT o.id,o.title,o.stage,o.currency,o.estimated_value FROM opportunities o
        JOIN leads l ON l.id=o.lead_id WHERE l.converted_account_id=:k ORDER BY o.id DESC""",
            k=key,
        )
        if subject == "account"
        else []
    )
    work = (
        rows(
            db,
            """SELECT w.id,w.kind,w.title,w.status,w.category,w.deadline,
        (SELECT label||' / '||result FROM work_events WHERE item_id=w.id
         AND kind IN ('API','ERP','Test','Approval') ORDER BY id DESC LIMIT 1) progress
        FROM work_items w WHERE w.account_id=:k ORDER BY w.id DESC""",
            k=key,
        )
        if (
            subject == "account"
            and role(db, user) in ("Super Admin", "Management", "Account Manager")
        )
        else []
    )
    return dict(contacts=contacts, events=events, deals=deals, work=work)


class Activity(Input):
    kind: Literal["Call", "Email", "Meeting", "Follow-up", "Note"]
    note: str = Field(min_length=1, max_length=3000)
    scheduled_at: AwareDatetime | None = None


@router.post("/history/{subject}/{key}")
def activity(subject: Subject, key: int, data: Activity, db: DB, user: Employee):
    access(db, user, subject, key, True)
    result = rows(
        db,
        f"""INSERT INTO interactions({subject}_id,author,kind,note,scheduled_at,done)
        VALUES(:k,:u,:kind,:note,:scheduled_at,:done) RETURNING id""",
        k=key,
        u=user.id,
        **data.model_dump(),
        done=data.scheduled_at is None,
    )
    db.commit()
    return result[0]


@router.post("/activities/{key}/complete")
def finish(key: int, db: DB, user: Employee):
    result = rows(
        db,
        """UPDATE interactions SET done=true WHERE id=:k AND NOT done
        AND (author=:u OR :manager) RETURNING id""",
        k=key,
        u=user.id,
        manager=role(db, user) in MANAGERS,
    )
    require(result, "No pending activity assigned to you", 409)
    db.commit()
    return result[0]
