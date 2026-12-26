from typing import Literal

from app.models import Role
from app.models import operations_v1 as t
from app.models.lifecycle import contacts, interactions
from app.routers.success import DB, Employee, Input, require, role
from app.services.operations import (
    ADMIN,
    add,
    allowed_boxes,
    change,
    deliver,
    draft,
    finish,
    many,
    now,
    one,
    queue,
    scope,
)
from fastapi import APIRouter, Response, UploadFile
from pydantic import AwareDatetime, EmailStr, Field
from sqlalchemy import select

router = APIRouter(prefix="/api/v1/ops", tags=["Tax and communications"])
STEPS = ["Registered", "Awaiting taxpayer", "ASP selected", "LINKED", "COMPLETED"]


class Tax(Input):
    tin_suffix: str = Field(pattern=r"^[0-9]{4}$")
    trn_suffix: str | None = Field(None, pattern=r"^[0-9]{4}$")
    registered_email: EmailStr
    emirate: str = Field(min_length=2, max_length=70)
    licence_reference: str = Field(min_length=2, max_length=100)
    consent_ref: str = Field(min_length=2, max_length=100)


@router.post("/{key}/tax")
def register(key: int, data: Tax, db: DB, user: Employee):
    account = scope(db, user, key, "tax")
    require(
        account.country.strip().lower()
        in ("ae", "uae", "united arab emirates", "u.a.e."),
        "UAE accounts only",
        422,
    )
    add(
        db,
        t.profiles,
        account_id=key,
        recorded_by=user.id,
        status=STEPS[0],
        **data.model_dump(),
    )
    draft(
        db,
        key,
        user,
        "emaratax",
        "EmaraTax onboarding",
        "Please sign in to the official EmaraTax portal to select your provider. Never share passwords or OTPs.",
        f"tax-{key}",
    )
    return finish(db, key, user, "tax", "Consent recorded", data.consent_ref)


class Verification(Input):
    target: str
    evidence: str = Field(min_length=2, max_length=150)


@router.post("/{key}/tax/verify")
def verify(key: int, data: Verification, db: DB, user: Employee):
    scope(db, user, key, "tax")
    p = one(db, t.profiles, account_id=key)
    require(
        p
        and data.target in STEPS
        and STEPS.index(data.target) == STEPS.index(p.status) + 1,
        "Complete the next checkpoint in order",
        409,
    )
    reference = p.profile_ref
    if data.target == "LINKED":
        reference = f"SIM-BP-{p.id:06d}"
        draft(
            db,
            key,
            user,
            "emaratax",
            "Complete your profile",
            "Linking recorded in the simulator. Complete the remaining profile fields.",
            f"linked-{key}",
        )
    change(db, t.profiles, p.id, status=data.target, profile_ref=reference)
    return finish(db, key, user, "tax", "Simulation / " + data.target, data.evidence)


class Box(Input):
    address: EmailStr
    display_name: str = Field(min_length=2, max_length=90)
    signature: str = Field(max_length=500)
    roles: list[str]
    enabled: bool = True


@router.post("/mailboxes")
def configure(data: Box, db: DB, user: Employee):
    require(role(db, user) == ADMIN)
    require(set(data.roles) <= set(db.scalars(select(Role.name))), "Unknown role", 422)
    values = data.model_dump()
    values["address"] = data.address.lower()
    box = one(db, t.mailboxes, address=values["address"])
    if box:
        change(db, t.mailboxes, box.id, **values)
    else:
        add(db, t.mailboxes, **values)
    db.commit()
    return {"ok": True}


def mailbox(db, user, box_id):
    box = next(
        (b for b in allowed_boxes(db, user) if b.id == box_id and b.enabled), None
    )
    require(box, "Mailbox access denied")
    return box


class Template(Input):
    mailbox_id: int
    name: str = Field(min_length=2, max_length=100)
    subject: str = Field(min_length=1, max_length=180)
    body: str = Field(min_length=1, max_length=8000)


@router.post("/templates")
def template(data: Template, db: DB, user: Employee):
    mailbox(db, user, data.mailbox_id)
    require(
        role(db, user)
        in (ADMIN, "Account Manager", "Training Manager", "Sales Manager")
    )
    old = one(db, t.templates, mailbox_id=data.mailbox_id, name=data.name)
    if old:
        change(db, t.templates, old.id, **data.model_dump())
    else:
        add(db, t.templates, **data.model_dump())
    db.commit()
    return {"ok": True}


class Mail(Input):
    mailbox_id: int
    peer: EmailStr
    subject: str = Field(min_length=1, max_length=180)
    body: str = Field(min_length=1, max_length=8000)
    reply_to: int | None = None
    inbound: bool = False
    reference: str | None = Field(None, max_length=100)


@router.post("/{key}/mail")
def compose(key: int, data: Mail, db: DB, user: Employee):
    account = scope(db, user, key, "mail")
    box = mailbox(db, user, data.mailbox_id)
    parent = (
        one(db, t.messages, id=data.reply_to, account_id=key, mailbox_id=box.id)
        if data.reply_to
        else None
    )
    peer = data.peer.lower()
    if data.reply_to:
        require(
            parent and parent.peer.lower() == peer, "Invalid thread or contact", 422
        )
    body = data.body
    if data.inbound:
        require(data.reference, "A test message ID is required", 422)
        profile = one(db, t.profiles, account_id=key)
        require(
            (profile and profile.registered_email.lower() == peer)
            or any(
                (c.email or "").lower() == peer
                for c in many(db, contacts, account_id=key)
            ),
            "Sender does not match this customer",
            422,
        )
    else:
        body = (
            body.replace("{{company}}", account.company_name) + "\n\n" + box.signature
        )
    ident = queue(
        db,
        key,
        user,
        box,
        peer,
        data.subject,
        body,
        f"inbound-{box.id}-{data.reference}" if data.inbound else None,
        parent.thread_key if parent else None,
        inbound=data.inbound,
    )
    require(ident, "Message already imported", 409)
    if data.inbound:
        add(
            db,
            interactions,
            account_id=key,
            author=user.id,
            kind="Email",
            note="Local inbox · " + data.subject,
            done=True,
        )
    return finish(
        db, key, user, "mail", "Imported" if data.inbound else "Draft", ident, id=ident
    )


class Dispatch(Input):
    action: Literal["approve", "cancel"]
    scheduled_at: AwareDatetime | None = None


@router.post("/{key}/mail/{ident}")
def dispatch(key: int, ident: int, data: Dispatch, db: DB, user: Employee):
    scope(db, user, key, "mail")
    msg = (
        db.execute(
            select(t.messages).filter_by(account_id=key, id=ident).with_for_update()
        )
        .mappings()
        .first()
    )
    require(msg, "Unknown message", 404)
    mailbox(db, user, msg.mailbox_id)
    if data.action == "cancel":
        require(msg.state in ("Draft", "Scheduled"), "Already processed", 409)
        change(db, t.messages, ident, state="Cancelled")
    else:
        require(msg.state == "Draft", "Only a draft may be approved", 409)
        change(
            db,
            t.messages,
            ident,
            actor=user.id,
            state="Scheduled",
            scheduled_at=data.scheduled_at or msg.scheduled_at or now(),
        )
        deliver(db, ident)
    return finish(db, key, user, "mail", data.action, ident)


@router.post("/{key}/files/{kind}/{parent}")
def attach(
    key: int,
    kind: Literal["mail", "training"],
    parent: int,
    file: UploadFile,
    db: DB,
    user: Employee,
):
    scope(db, user, key, kind)
    if kind == "mail":
        m = one(db, t.messages, id=parent, account_id=key)
        require(m and m.state == "Draft", "Select a draft", 409)
        mailbox(db, user, m.mailbox_id)
    else:
        s = one(db, t.sessions, id=parent, account_id=key)
        require(s and (role(db, user) != "Platform Trainer" or user.id == s.trainer_id))
    content = file.file.read(2097153)
    require(0 < len(content) <= 2097152, "File limit 2 MiB", 413)
    ident = add(
        db,
        t.files,
        account_id=key,
        filename=(file.filename or "attachment")[:150],
        content=content,
        message_id=parent if kind == "mail" else None,
        session_id=parent if kind == "training" else None,
    )
    return finish(db, key, user, kind, "File attached", ident, id=ident)


def download(row):
    return Response(
        bytes(row.content),
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": "attachment",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


@router.get("/{key}/files/{ident}")
def retrieve(key: int, ident: int, db: DB, user: Employee):
    row = one(db, t.files, id=ident, account_id=key)
    require(row, "Unknown file", 404)
    scope(db, user, key, "mail" if row.message_id else "training", False)
    if row.message_id:
        mailbox(db, user, one(db, t.messages, id=row.message_id).mailbox_id)
    elif role(db, user) == "Platform Trainer":
        require(one(db, t.sessions, id=row.session_id).trainer_id == user.id)
    return download(row)
