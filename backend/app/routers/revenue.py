from datetime import date, timedelta
from decimal import Decimal
from typing import Literal

from app.models import Lead, Opportunity, User, WorkItem
from app.models import operations_v1 as t
from app.models.lifecycle import subscriptions
from app.routers.success import DB, SALES, Employee, Input, require
from app.services.operations import (
    ADMIN,
    AM,
    MANAGER,
    add,
    change,
    finish,
    now,
    one,
    role,
    scope,
)
from app.services.signals import evaluate, invoices, snapshot
from fastapi import APIRouter
from pydantic import Field

router = APIRouter(prefix="/api/v1/ops", tags=["Activation and revenue"])


class Plan(Input):
    name: str = Field(min_length=2, max_length=120)
    allowance: int = Field(gt=0, le=1000000000)
    billing: Literal["Prepaid", "Postpaid"]
    warning: int = Field(75, ge=1, le=99)
    critical: int = Field(90, ge=2, le=100)


@router.post("/plans")
def plan(data: Plan, db: DB, user: Employee):
    require(role(db, user) in (ADMIN, MANAGER))
    require(data.warning < data.critical, "Check threshold order", 422)
    key = add(db, t.plans, **data.model_dump())
    db.commit()
    return {"id": key}


class Contract(Input):
    plan_id: int
    period_start: date
    renewal: date
    amount: Decimal = Field(max_digits=15, decimal_places=2, ge=0)
    currency: Literal["AED", "USD", "SAR", "INR", "EUR", "GBP"]
    state: Literal["Active", "Paused", "Cancelled"] = "Active"


@router.post("/{key}/contract")
def contract(key: int, data: Contract, db: DB, user: Employee):
    scope(db, user, key, "billing")
    plan = one(db, t.plans, id=data.plan_id)
    require(plan and data.period_start < data.renewal, "Invalid plan or term", 422)
    sub = one(db, subscriptions, account_id=key)
    fields = dict(
        plan=plan.name, amount=data.amount, currency=data.currency, renewal=data.renewal
    )
    if sub:
        change(db, subscriptions, sub.id, **fields, updated_at=now())
    else:
        add(db, subscriptions, account_id=key, health="Healthy", **fields)
    current = one(db, t.rights, account_id=key)
    values = dict(plan_id=plan.id, state=data.state, period_start=data.period_start)
    if current:
        change(db, t.rights, current.id, **values)
    else:
        add(db, t.rights, account_id=key, **values)
    evaluate(db, key, user)
    return finish(
        db,
        key,
        user,
        "billing",
        data.state,
        f"{plan.name} / {data.period_start} / {data.renewal} / {data.currency} {data.amount}",
    )


class Amount(Input):
    reference: str = Field(min_length=2, max_length=100)
    amount: Decimal = Field(gt=0, max_digits=15, decimal_places=2)


class Bill(Amount):
    due: date


@router.post("/{key}/bills")
def bill(key: int, data: Bill, db: DB, user: Employee):
    scope(db, user, key, "billing")
    sub = one(db, subscriptions, account_id=key)
    require(
        sub and one(db, t.rights, account_id=key), "Set up an entitlement first", 409
    )
    ident = add(db, t.bills, account_id=key, currency=sub.currency, **data.model_dump())
    evaluate(db, key, user)
    return finish(db, key, user, "billing", "Invoice recorded", ident, id=ident)


class Payment(Amount):
    method: Literal["Bank confirmation", "Simulated card"]


@router.post("/{key}/bills/{bid}/payments")
def payment(key: int, bid: int, data: Payment, db: DB, user: Employee):
    scope(db, user, key, "billing")
    item = next((r for r in invoices(db, key) if r.id == bid), None)
    require(
        item and data.amount <= item.balance,
        "Payment exceeds balance or wrong invoice",
        409,
    )
    add(db, t.payments, bill_id=bid, account_id=key, **data.model_dump())
    evaluate(db, key, user)
    return finish(db, key, user, "billing", "Simulation / receipt", data.reference)


TRANSITIONS = {
    "Not ready": ["Requested"],
    "Requested": ["Approved", "Not ready"],
    "Approved": ["Provisioned"],
    "Provisioned": ["Verified"],
    "Verified": ["Live"],
    "Live": ["Restricted", "Suspended", "Closed"],
    "Restricted": ["Requested", "Closed"],
    "Suspended": ["Requested", "Closed"],
    "Closed": [],
}


class Transition(Input):
    target: str
    evidence: str = Field(min_length=2, max_length=200)


@router.post("/{key}/activation")
def activation(key: int, data: Transition, db: DB, user: Employee):
    scope(db, user, key, "production")
    state = snapshot(db, key)
    p = state["production"]
    current = p.state if p else "Not ready"
    target = data.target
    require(target in TRANSITIONS[current], "Invalid production transition", 409)
    if target in ("Requested", "Approved", "Provisioned", "Verified", "Live"):
        require(state["ready"], "Complete all mandatory readiness checks", 409)
    fields = {"state": target}
    if target == "Requested":
        fields.update(
            requested_by=user.id, approved_by=None, verified_at=None, connection=None
        )
    elif target in ("Approved", "Not ready"):
        require(
            role(db, user) in (ADMIN, AM) and p.requested_by != user.id,
            "A different authorized reviewer is required",
        )
        fields.update(approved_by=user.id if target == "Approved" else None)
    elif target == "Provisioned":
        fields.update(provider_ref=f"SIM-PROD-{key:06d}")
    elif target == "Verified":
        fields.update(verified_at=now(), connection="Healthy")
    elif target == "Live":
        require(
            p.approved_by and p.verified_at and p.connection == "Healthy",
            "Approval and verification required",
            409,
        )
        fields.update(activated_at=now())
    else:
        require(role(db, user) in (ADMIN, AM))
    if p:
        change(db, t.production, p.id, **fields)
    else:
        add(db, t.production, account_id=key, **fields)
    evaluate(db, key, user)
    return finish(db, key, user, "production", "Simulated " + target, data.evidence)


class Batch(Input):
    reference: str = Field(min_length=2, max_length=100)
    accepted: int = Field(ge=0, le=100000000)
    failed: int = Field(ge=0, le=100000000)
    pending: int = Field(ge=0, le=100000000)
    connectivity: Literal["Healthy", "Failed"]


def incident(db, key, user, subject):
    ticket = WorkItem(
        kind="support",
        account_id=key,
        title=subject,
        details="Internal production simulator alert",
        status="Open",
        created_by=user.id,
        category="Production review",
        priority="high",
        deadline=now() + timedelta(hours=8),
    )
    db.add(ticket)
    db.flush()
    return ticket.id


@router.post("/{key}/metrics")
def batch(key: int, data: Batch, db: DB, user: Employee):
    scope(db, user, key, "production")
    p = one(db, t.production, account_id=key)
    require(p and p.state == "Live", "Production simulator is not live", 409)
    add(db, t.metrics, account_id=key, **data.model_dump())
    change(
        db,
        t.production,
        p.id,
        connection=data.connectivity,
        verified_at=now(),
        first_invoice_at=p.first_invoice_at or (now() if data.accepted else None),
    )
    evaluate(db, key, user)
    if data.failed >= 3 or data.connectivity == "Failed":
        issue = one(db, t.signals, account_id=key, code="Technical", cleared_at=None)
        if issue and not issue.ticket_id:
            change(
                db,
                t.signals,
                issue.id,
                ticket_id=incident(
                    db, key, user, "Production incident / " + data.reference
                ),
            )
    return finish(db, key, user, "production", "Simulation / batch", data.reference)


@router.post("/{key}/evaluate")
def refresh(key: int, db: DB, user: Employee):
    scope(db, user, key, "signals")
    evaluate(db, key, user)
    db.commit()
    return {"ok": True}


class Response(Input):
    action: Literal["Acknowledge", "Resolve", "Ticket", "Opportunity"]
    note: str = Field(min_length=2, max_length=300)
    seller: int | None = None


@router.post("/{key}/signals/{sid}")
def respond(key: int, sid: int, data: Response, db: DB, user: Employee):
    account = scope(db, user, key, "signals")
    evaluate(db, key, user)
    signal = one(db, t.signals, account_id=key, id=sid)
    require(
        signal and not signal.cleared_at and signal.state != "Resolved",
        "Signal is closed",
        409,
    )
    if data.action == "Opportunity":
        seller = db.get(User, data.seller) if data.seller else user
        require(
            seller
            and seller.is_active
            and role(db, seller) in SALES
            and role(db, user) in (ADMIN, MANAGER)
        )
        require(
            signal.code in ("Expansion", "Renewal") and not signal.deal_id,
            "No eligible new opportunity",
            409,
        )
        lead = Lead(
            company_name=account.company_name,
            country=account.country,
            owner_id=seller.id,
            notes=f"Customer #{key} · {signal.code}",
            status="qualified",
        )
        db.add(lead)
        db.flush()
        sub = one(db, subscriptions, account_id=key)
        deal = Opportunity(
            lead_id=lead.id,
            title=f"{signal.code} / {account.company_name}"[:200],
            owner_id=seller.id,
            estimated_value=sub.amount,
            currency=sub.currency,
            notes=data.note,
        )
        db.add(deal)
        db.flush()
        change(db, t.signals, sid, deal_id=deal.id)
    elif data.action == "Ticket":
        require(not signal.ticket_id, "Ticket already created", 409)
        change(
            db,
            t.signals,
            sid,
            ticket_id=incident(db, key, user, signal.code + " / " + data.note[:140]),
        )
    change(
        db,
        t.signals,
        sid,
        owner_id=user.id,
        state="Resolved" if data.action == "Resolve" else "Acknowledged",
    )
    return finish(db, key, user, "signals", data.action, f"#{sid} / {data.note}")
