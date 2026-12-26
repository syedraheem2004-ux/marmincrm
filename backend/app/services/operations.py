"""Account scoping, append-only business history and local-only mail delivery."""

from datetime import datetime, timezone
from uuid import uuid4

from app.models import Account, User
from app.models import operations_v1 as t
from app.models.lifecycle import contacts, interactions
from app.routers.success import require, role
from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

ADMIN = "Super Admin"
AM = "Account Manager"
IMPL = "Implementation Engineer"
MANAGER = "Sales Manager"
TRAINERS = ("Training Manager", "Platform Trainer")
AREAS = {
    "tax": (AM, IMPL),
    "mail": (AM, IMPL, MANAGER, "Sales Executive", "Support Engineer", *TRAINERS),
    "training": (AM, IMPL, *TRAINERS),
    "production": (AM, IMPL),
    "billing": (AM, MANAGER),
    "signals": (AM, MANAGER),
    "reports": (AM, MANAGER, IMPL, *TRAINERS, "Support Engineer", "Sales Executive"),
}


def now():
    return datetime.now(timezone.utc)


def scope(db, user, key, area, write=True):
    name = role(db, user)
    require(
        name == ADMIN
        or name in AREAS[area]
        or (not write and name == "Management" and area != "mail")
    )
    account = db.get(Account, key, with_for_update=write)
    require(
        account and account.status != "inactive",
        "Select an active customer record",
        404,
    )
    if name in (AM, "Sales Executive"):
        require(account.owner_id == user.id)
    if name == "Platform Trainer":
        require(
            db.scalar(
                select(t.sessions.c.id).where(
                    t.sessions.c.trainer_id == user.id, t.sessions.c.account_id == key
                )
            )
        )
    return account


def one(db, table, **filters):
    return db.execute(select(table).filter_by(**filters)).mappings().first()


def many(db, table, **filters):
    return (
        db.execute(select(table).filter_by(**filters).order_by(table.c.id.desc()))
        .mappings()
        .all()
    )


def add(db, table, **values):
    try:
        return db.scalar(table.insert().values(**values).returning(table.c.id))
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Duplicate reference or invalid relationship") from exc


def change(db, table, key, **values):
    db.execute(update(table).where(table.c.id == key).values(**values))


def log(db, key, user, area, action, detail):
    add(
        db,
        t.journal,
        account_id=key,
        actor=user.id if user else None,
        area=area,
        action=action,
        detail=str(detail)[:500],
    )


def finish(db, key, user, area, action, detail, **extra):
    log(db, key, user, area, action, detail)
    db.commit()
    return {"ok": True, **extra}


def allowed_boxes(db, user):
    name = role(db, user)
    return [
        b
        for b in many(db, t.mailboxes)
        if name == ADMIN or (b.enabled and name in b.roles)
    ]


def queue(
    db,
    key,
    user,
    box,
    peer,
    subject,
    body,
    dedupe=None,
    thread=None,
    when=None,
    inbound=False,
):
    state = "Inbox" if inbound else "Draft"
    stmt = (
        insert(t.messages)
        .values(
            account_id=key,
            mailbox_id=box.id,
            actor=user.id if user else None,
            peer=peer,
            subject=subject,
            body=body,
            state=state,
            scheduled_at=when,
            thread_key=thread or uuid4().hex,
            dedupe=dedupe,
            delivered_at=now() if inbound else None,
        )
        .on_conflict_do_nothing(index_elements=["dedupe"])
    )
    return db.scalar(stmt.returning(t.messages.c.id))


def draft(db, key, user, box_name, subject, body, dedupe, peer=None, when=None):
    box = one(db, t.mailboxes, address=box_name + "@marmin.example")
    if not peer:
        profile = one(db, t.profiles, account_id=key)
        peer = (
            profile.registered_email
            if profile
            else db.scalar(
                select(contacts.c.email)
                .where(contacts.c.account_id == key, contacts.c.email.is_not(None))
                .order_by(contacts.c.id)
            )
        )
    if box and box.enabled and peer:
        return queue(
            db,
            key,
            user,
            box,
            peer,
            subject,
            body + "\n\n" + box.signature,
            dedupe,
            when=when,
        )


def deliver(db, key=None):
    # The database is the entire mail transport. No SMTP, Graph or external delivery.
    m = t.messages.c
    query = select(t.messages).where(m.state == "Scheduled", m.scheduled_at <= now())
    if key is not None:
        query = query.where(m.id == key)
    batch = (
        db.execute(query.order_by(m.id).limit(100).with_for_update(skip_locked=True))
        .mappings()
        .all()
    )
    for msg in batch:
        actor = db.get(User, msg.actor)
        customer = db.get(Account, msg.account_id)
        if (
            not actor
            or not actor.is_active
            or customer.status == "inactive"
            or not any(
                b.id == msg.mailbox_id and b.enabled for b in allowed_boxes(db, actor)
            )
            or (
                role(db, actor) in (AM, "Sales Executive")
                and customer.owner_id != actor.id
            )
        ):
            change(db, t.messages, msg.id, state="Cancelled")
            continue
        change(db, t.messages, msg.id, state="Local sent", delivered_at=now())
        add(
            db,
            interactions,
            account_id=msg.account_id,
            author=msg.actor,
            kind="Email",
            note="Local delivery · " + msg.subject,
            done=True,
        )
        log(db, msg.account_id, actor, "mail", "Local delivery", msg.id)
    return len(batch)
