"""Read models for the operations workspace. Respect field and department scopes."""

from app.models import Account, Role
from app.models import operations_v1 as t
from app.models.lifecycle import contacts
from app.routers.communications import STEPS
from app.routers.insights import generate
from app.routers.revenue import TRANSITIONS
from app.routers.success import DB, Employee, Input, require, role, rows
from app.services.operations import (
    ADMIN,
    AM,
    AREAS,
    MANAGER,
    allowed_boxes,
    many,
    one,
    scope,
)
from app.services.signals import snapshot
from fastapi import APIRouter
from sqlalchemy import select

router = APIRouter(prefix="/api/v1/ops", tags=["Operations"])


@router.get("/directory")
def directory(db: DB, user: Employee):
    name = role(db, user)
    areas = [
        k
        for k in AREAS
        if name == ADMIN or name in AREAS[k] or (name == "Management" and k != "mail")
    ]
    stmt = select(
        Account.id, Account.company_name, Account.country, Account.status
    ).where(Account.status != "inactive")
    if name in (AM, "Sales Executive"):
        stmt = stmt.where(Account.owner_id == user.id)
    if name == "Platform Trainer":
        stmt = stmt.where(
            Account.id.in_(
                select(t.sessions.c.account_id).filter_by(trainer_id=user.id)
            )
        )
    accounts = (
        db.execute(stmt.order_by(Account.company_name, Account.id)).mappings().all()
    )
    return dict(
        accounts=accounts,
        areas=areas,
        roles=list(db.scalars(select(Role.name))) if name == ADMIN else [],
    )


@router.get("/{key}/view/{area}")
def view(key: int, area: str, db: DB, user: Employee):
    require(area in AREAS, "Unknown section", 404)
    scope(db, user, key, area, False)
    name = role(db, user)
    result = {}
    if area == "tax":
        result.update(profile=one(db, t.profiles, account_id=key), steps=STEPS)
    if area == "mail":
        boxes = allowed_boxes(db, user)
        ids = [b.id for b in boxes]
        mail = (
            db.execute(
                select(t.messages)
                .filter_by(account_id=key)
                .where(t.messages.c.mailbox_id.in_(ids))
                .order_by(t.messages.c.id.desc())
            )
            .mappings()
            .all()
        )
        result.update(
            boxes=boxes,
            messages=mail,
            templates=db.execute(
                select(t.templates).where(t.templates.c.mailbox_id.in_(ids))
            )
            .mappings()
            .all(),
        )
        parent = t.files.c.message_id.in_([m.id for m in mail])
    if area == "training":
        sessions = [
            s
            for s in many(db, t.sessions, account_id=key)
            if name != "Platform Trainer" or s.trainer_id == user.id
        ]
        ids = [s.id for s in sessions]
        participants = [
            {k: v for k, v in e.items() if k != "access_digest"}
            for e in many(db, t.enrolments, account_id=key)
            if e.session_id in ids
        ]
        programs = [
            {k: v for k, v in p.items() if k != "questions"}
            for p in many(db, t.programs)
        ]
        result.update(
            sessions=sessions,
            programs=programs,
            participants=participants,
            trainers=rows(
                db,
                """SELECT u.id,u.full_name FROM users u JOIN roles r ON r.id=u.role_id
             WHERE u.is_active AND r.name IN ('Platform Trainer','Training Manager','Implementation Engineer','Super Admin') ORDER BY u.id""",
            ),
            attempts=db.execute(
                select(
                    t.attempts.c.enrolment_id,
                    t.attempts.c.score,
                    t.attempts.c.created_at,
                ).where(t.attempts.c.enrolment_id.in_([e["id"] for e in participants]))
            )
            .mappings()
            .all(),
        )
        parent = t.files.c.session_id.in_(ids)
    if area in ("training", "mail"):
        result.update(
            contacts=many(db, contacts, account_id=key),
            files=db.execute(
                select(
                    t.files.c.id,
                    t.files.c.session_id,
                    t.files.c.message_id,
                    t.files.c.filename,
                ).where(parent)
            )
            .mappings()
            .all(),
        )
    if area in ("production", "reports", "billing", "signals"):
        state = snapshot(db, key)
        if area == "production":
            result.update(
                {k: state[k] for k in ("production", "checks", "ready", "totals")}
            )
            result.update(
                next=TRANSITIONS[
                    state["production"].state if state["production"] else "Not ready"
                ],
                batches=many(db, t.metrics, account_id=key),
            )
        elif area == "billing":
            result.update(
                **state,
                plans=many(db, t.plans),
                payments=many(db, t.payments, account_id=key),
            )
        elif area == "signals":
            result.update(
                **state,
                signals=many(db, t.signals, account_id=key),
                scores=many(db, t.scores, account_id=key)[:30],
            )
        else:
            result.update(
                {k: state[k] for k in ("ready", "trained", "learners", "feedback")}
            )
            if name in (ADMIN, AM, MANAGER, "Management"):
                result.update(**state)
                result["rollup"] = rows(
                    db,
                    """SELECT a.id,a.company_name,p.state production,s.renewal,
                    (SELECT count(*) FROM subscription_signals f WHERE f.account_id=a.id AND f.state!='Resolved') alerts,
                    (SELECT count(*) FROM enrolments e WHERE e.account_id=a.id AND e.certificate IS NOT NULL) certificates,
                    (SELECT score FROM health_scores h WHERE h.account_id=a.id ORDER BY h.id DESC LIMIT 1) health
                    FROM accounts a LEFT JOIN production_accounts p ON p.account_id=a.id
                    LEFT JOIN subscriptions s ON s.account_id=a.id WHERE a.status!='inactive'
                    AND (:wide OR a.owner_id=:uid) ORDER BY a.company_name""",
                    wide=name != AM,
                    uid=user.id,
                )
    if area != "mail" and name != "Platform Trainer":
        result["history"] = many(db, t.journal, account_id=key, area=area)[:50]
    return result


class Brief(Input):
    external: bool = False


@router.post("/{key}/insights")
def insights(key: int, data: Brief, db: DB, user: Employee):
    scope(db, user, key, "signals", False)
    state = snapshot(db, key)
    missing = [k for k, v in state["checks"].items() if v is False]
    facts = {
        "incomplete": missing,
        "health": state["score"],
        "coverage": state["coverage"],
        "signals": state["reasons"],
        "usage_percent": state["usage"],
        "certified": state["trained"],
        "learners": state["learners"],
        "feedback": state["feedback"],
        "open_tickets": state["tickets"],
    }
    if data.external:
        return {"text": generate(facts), "source": "OpenAI"}
    tasks = missing + [r[1] for r in state["reasons"].values()]
    return {
        "source": "Local rules",
        "text": "\n".join(tasks or ["No outstanding readiness checks or risk flags."])
        + f"\nTraining: {state['trained']} certificates / {state['learners']} enrolments.\n"
        + "Draft · Hello, could we arrange a review of "
        + (tasks[0] if tasks else "your next subscription period")
        + "?",
    }
