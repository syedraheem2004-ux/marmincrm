"""Read models for the operations workspace. Respect field and department scopes."""

from app.core.config import settings
from app.models import Account, Role
from app.models import operations_v1 as t
from app.models.lifecycle import contacts
from app.routers.success import DB, Employee, require, role
from app.services.operations import (
    ADMIN,
    AM,
    AREAS,
    allowed_boxes,
    many,
    scope,
)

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
        areas=[k for k in areas if k == "mail"],
        roles=list(db.scalars(select(Role.name))) if name == ADMIN and not settings.SINGLE_ADMIN else [],
    )


@router.get("/{key}/view/{area}")
def view(key: int, area: str, db: DB, user: Employee):
    require(area == "mail", "Unknown section", 404)
    scope(db, user, key, area, False)
    result = {}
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
    return result
