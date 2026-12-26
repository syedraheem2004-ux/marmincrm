"""Explainable, deterministic reminders. All provider measurements are simulated."""

from datetime import timedelta

from app.models import Account, WorkItem
from app.models import operations_v1 as t
from app.models.lifecycle import contacts, interactions, subscriptions
from app.routers.success import rows
from app.services.operations import add, change, draft, many, now, one
from sqlalchemy import func, select


def invoices(db, key):
    return rows(
        db,
        """SELECT b.*,b.amount-coalesce(sum(p.amount),0) balance FROM subscription_bills b
        LEFT JOIN subscription_payments p ON p.bill_id=b.id WHERE b.account_id=:k
        GROUP BY b.id ORDER BY b.due""",
        k=key,
    )


def snapshot(db, key):
    today = now().date()
    account = db.get(Account, key)
    profile = one(db, t.profiles, account_id=key)
    prod = one(db, t.production, account_id=key)
    sub = one(db, subscriptions, account_id=key)
    right = one(db, t.rights, account_id=key)
    plan = one(db, t.plans, id=right.plan_id) if right else None
    people = many(db, t.enrolments, account_id=key)
    certified = sum(bool(e.certificate) for e in people)
    ratings = [e.rating for e in people if e.rating]
    avg = round(sum(ratings) / len(ratings), 1) if ratings else None
    # A later passed session satisfies an earlier retraining need for that course.
    sessions = {s.id: s.program_id for s in many(db, t.sessions, account_id=key)}
    required = {(e.contact_id, sessions[e.session_id]) for e in people}
    trained = {(e.contact_id, sessions[e.session_id]) for e in people if e.certificate}
    bills = invoices(db, key)
    overdue = [b for b in bills if b.balance and b.due < today]
    active = bool(
        right
        and sub
        and sub.plan == plan.name
        and right.period_start <= today <= sub.renewal
        and right.state == "Active"
    )
    emirates = account.country.lower().strip() in (
        "ae",
        "uae",
        "united arab emirates",
        "u.a.e.",
    )
    checks = {
        "Customer registered": account.status != "inactive",
        "UAE profile completed (simulation)": bool(
            profile and profile.status == "COMPLETED"
        )
        if emirates
        else None,
        "Customer email on record": bool(
            profile
            or db.scalar(
                select(contacts.c.id).where(
                    contacts.c.account_id == key, contacts.c.email.is_not(None)
                )
            )
        ),
        "Integration and acceptance recorded": bool(
            db.scalar(
                select(WorkItem.id).filter_by(
                    account_id=key, kind="onboarding", status="Live"
                )
            )
        ),
        "Training passed": bool(required and required == trained),
        "Subscription in term": active,
        "No overdue balance": not overdue,
    }
    batches = many(db, t.metrics, account_id=key)
    period = [m for m in batches if right and m.created_at.date() >= right.period_start]
    totals = {k: sum(m[k] for m in period) for k in ("accepted", "failed", "pending")}
    used = round(100 * totals["accepted"] / plan.allowance, 2) if plan else None
    tickets = db.scalar(
        select(func.count(WorkItem.id)).where(
            WorkItem.account_id == key,
            WorkItem.kind == "support",
            WorkItem.status != "Resolved",
        )
    )
    engagement = db.scalar(
        select(func.max(interactions.c.happened_at)).where(
            interactions.c.account_id == key,
            interactions.c.done,
            interactions.c.kind.in_(["Call", "Meeting", "Email"]),
        )
    )
    days = (sub.renewal - today).days if sub else None
    live = prod and prod.state == "Live"
    reasons = {}

    def flag(code, severity, reason):
        reasons[code] = (severity, reason)

    if days is not None and days <= 90:
        flag(
            "Renewal",
            "Critical" if days <= 7 else "High" if days <= 30 else "Medium",
            f"Renewal in {days} days" if days >= 0 else f"Expired {-days} days ago",
        )
    if overdue:
        flag("Payment", "Critical", f"{len(overdue)} overdue subscription invoice(s)")
    elif any(b.balance for b in bills):
        flag("Payment", "Medium", "Open balance — check payment deadline")
    if plan and used >= plan.warning:
        flag(
            "Usage",
            "Critical"
            if used >= 100
            else "High"
            if used >= plan.critical
            else "Medium",
            f"{used}% of allowance consumed",
        )
        if used >= plan.critical:
            flag("Expansion", "High", "Review additional invoice capacity")
    if (
        live and (not batches or batches[0].created_at < now() - timedelta(days=7))
    ) or (active and used < 20 and (today - right.period_start).days >= 7):
        flag(
            "Adoption",
            "Medium",
            "Review recent production activity and refresher training",
        )
    if prod and (
        prod.state in ("Restricted", "Suspended")
        or prod.connection == "Failed"
        or (batches and batches[0].failed > 0)
    ):
        flag("Technical", "High", "Review latest batch or production restrictions")
    if avg is not None and avg < 3:
        flag("Satisfaction", "High", f"Training feedback {avg}/5")
    if tickets >= 3:
        flag("Support", "High", f"{tickets} unresolved tickets")
    if required - trained:
        flag(
            "Training",
            "Medium",
            f"{len(required - trained)} outstanding learner/course pairs",
        )
    factors = {
        "Payment": (0 if overdue else 25, 25) if bills else None,
        "Usage": (4 if used < 20 else 20, 20) if period else None,
        "Integration": (0 if "Technical" in reasons else 15, 15)
        if prod and prod.connection
        else None,
        "Support": (max(0, 15 - 5 * tickets), 15),
        "Engagement": (10 if engagement > now() - timedelta(days=30) else 0, 10)
        if engagement
        else None,
        "Training": (round(10 * len(trained) / len(required)), 10)
        if required
        else None,
        "Feedback": (round(avg), 5) if avg is not None else None,
    }
    possible = sum(v[1] for v in factors.values() if v)
    score = (
        round(100 * sum(v[0] for v in factors.values() if v) / possible)
        if possible >= 40
        else None
    )
    if (
        (score is not None and score < 50)
        or overdue
        and ("Technical" in reasons or "Adoption" in reasons)
    ):
        flag(
            "Retention",
            "Critical",
            "Review payment, service and adoption with the customer",
        )
    return dict(
        checks=checks,
        ready=all(v for v in checks.values() if v is not None),
        production=prod,
        subscription=sub,
        entitlement=right,
        plan=plan,
        bills=bills,
        totals=totals,
        usage=used,
        score=score,
        coverage=possible,
        factors=factors,
        tickets=tickets,
        trained=certified,
        learners=len(people),
        feedback=avg,
        reasons=reasons,
    )


def evaluate(db, key, user=None):
    state = snapshot(db, key)
    previous = {
        r.code: r for r in many(db, t.signals, account_id=key) if not r.cleared_at
    }
    for code, (severity, reason) in state["reasons"].items():
        existing = previous.pop(code, None)
        if not existing:
            sid = add(
                db,
                t.signals,
                account_id=key,
                code=code,
                severity=severity,
                reason=reason,
                state="Open",
            )
            if code in ("Renewal", "Payment", "Expansion", "Training"):
                draft(
                    db,
                    key,
                    user,
                    "training" if code == "Training" else "accounts",
                    code + " review",
                    "Could we schedule a review of your "
                    + code.lower()
                    + " requirements?",
                    f"signal-{sid}",
                )
        elif (existing.severity, existing.reason) != (severity, reason):
            change(
                db,
                t.signals,
                existing.id,
                reason=reason,
                severity=severity,
                state="Open" if severity != existing.severity else existing.state,
            )
    for issue in previous.values():
        change(db, t.signals, issue.id, state="Resolved", cleared_at=now())
        db.execute(
            t.messages.update()
            .where(
                t.messages.c.dedupe == f"signal-{issue.id}",
                t.messages.c.state.in_(["Draft", "Scheduled"]),
            )
            .values(state="Cancelled")
        )
    last = (
        db.execute(
            select(t.scores)
            .filter_by(account_id=key)
            .order_by(t.scores.c.id.desc())
            .limit(1)
        )
        .mappings()
        .first()
    )
    factors = {k: list(v) if v else None for k, v in state["factors"].items()}
    if state["score"] is not None and (not last or last.factors != factors):
        add(db, t.scores, account_id=key, score=state["score"], factors=factors)
    return state
