"""Training calendar, delivery and limited-access learner portal."""

import hashlib
import secrets
from datetime import timedelta
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.models import Account, User
from app.models import operations_v1 as t
from app.models.lifecycle import contacts
from app.routers.communications import download
from app.routers.success import DB, Employee, Input, require, role
from app.services.operations import (
    ADMIN,
    AM,
    IMPL,
    TRAINERS,
    add,
    change,
    draft,
    finish,
    many,
    now,
    one,
    scope,
)
from fastapi import APIRouter, Header
from pydantic import AwareDatetime, Field
from sqlalchemy import select, text

router = APIRouter(prefix="/api/v1/ops", tags=["Learning"])


class Question(Input):
    prompt: str = Field(min_length=3, max_length=500)
    choices: list[str] = Field(min_length=2, max_length=6)
    answer: int = Field(ge=0)


class Program(Input):
    name: str = Field(min_length=2, max_length=120)
    material: str = Field(min_length=2, max_length=10000)
    topics: list[str] = Field(min_length=1, max_length=40)
    questions: list[Question] = Field(min_length=1, max_length=50)
    pass_mark: int = Field(80, ge=1, le=100)
    attempt_limit: int = Field(3, ge=1, le=10)
    minutes: int = Field(15, ge=1, le=180)


@router.post("/programs")
def program(data: Program, db: DB, user: Employee):
    require(role(db, user) in (ADMIN, TRAINERS[0]))
    require(
        len(set(data.topics)) == len(data.topics)
        and all(0 < len(x) <= 180 for x in data.topics),
        "Provide distinct topics",
        422,
    )
    for q in data.questions:
        require(
            q.answer < len(q.choices)
            and len(set(q.choices)) == len(q.choices)
            and all(0 < len(x) <= 300 for x in q.choices),
            "Invalid assessment choices",
            422,
        )
    ident = add(db, t.programs, **data.model_dump())
    db.commit()
    return {"id": ident}


class Schedule(Input):
    starts_at: AwareDatetime
    duration: int = Field(ge=10, le=480)
    zone: str = "Asia/Dubai"
    location: str = Field(min_length=2, max_length=500)
    language: str = Field("English", min_length=1, max_length=50)
    mode: Literal["Online", "On site", "Hybrid", "Recorded", "Self-paced"] = "Online"


class Training(Schedule):
    trainer_id: int
    program_id: int


def free_slot(db, trainer, data, exclude=0):
    try:
        ZoneInfo(data.zone)
    except (ValueError, ZoneInfoNotFoundError):
        require(False, "Use an IANA time zone", 422)
    db.execute(
        text("SELECT pg_advisory_xact_lock(4701,:trainer)"), {"trainer": trainer}
    )
    overlap = db.scalar(
        text("""SELECT id FROM learning_sessions WHERE trainer_id=:trainer AND id!=:exclude
        AND state='Scheduled' AND starts_at<:end AND starts_at+duration*interval '1 minute'>:start"""),
        dict(
            trainer=trainer,
            exclude=exclude,
            start=data.starts_at,
            end=data.starts_at + timedelta(minutes=data.duration),
        ),
    )
    require(not overlap, "Trainer already booked", 409)


@router.post("/{key}/sessions")
def create(key: int, data: Training, db: DB, user: Employee):
    scope(db, user, key, "training")
    require(role(db, user) in (ADMIN, AM, TRAINERS[0], IMPL))
    trainer = db.get(User, data.trainer_id)
    require(
        trainer
        and trainer.is_active
        and role(db, trainer) in (ADMIN, IMPL, *TRAINERS)
        and one(db, t.programs, id=data.program_id),
        "Choose an active trainer and program",
        422,
    )
    free_slot(db, trainer.id, data)
    sid = add(
        db,
        t.sessions,
        account_id=key,
        state="Scheduled",
        completed_topics=[],
        **data.model_dump(),
    )
    return finish(db, key, user, "training", "Scheduled", sid, id=sid)


def session(db, user, key, sid):
    scope(db, user, key, "training")
    s = one(db, t.sessions, id=sid, account_id=key)
    require(s, "Unknown session", 404)
    require(role(db, user) != TRAINERS[1] or s.trainer_id == user.id)
    return s


def invite(db, key, user, s, c, eid):
    prefix = f"invite-{eid}-{s.starts_at.isoformat()}"
    title = one(db, t.programs, id=s.program_id).name
    body = f"{title} · {s.starts_at.astimezone(ZoneInfo(s.zone)).isoformat()} ({s.zone}) · {s.duration} minutes. {s.location}"
    draft(db, key, user, "training", "Training invitation", body, prefix, c.email)
    for hours in [24, 1]:
        due = s.starts_at - timedelta(hours=hours)
        if due > now():
            draft(
                db,
                key,
                user,
                "training",
                f"Training in {hours} hours",
                body,
                prefix + f"-{hours}",
                c.email,
                due,
            )


@router.patch("/{key}/sessions/{sid}")
def reschedule(key: int, sid: int, data: Schedule, db: DB, user: Employee):
    s = session(db, user, key, sid)
    require(s.state == "Scheduled", "Session already delivered", 409)
    free_slot(db, s.trainer_id, data, sid)
    change(db, t.sessions, sid, **data.model_dump())
    for e in many(db, t.enrolments, session_id=sid):
        db.execute(
            t.messages.update()
            .where(
                t.messages.c.dedupe.like(f"invite-{e.id}-%"),
                t.messages.c.state.in_(["Draft", "Scheduled"]),
            )
            .values(state="Cancelled")
        )
        invite(
            db,
            key,
            user,
            one(db, t.sessions, id=sid),
            one(db, contacts, id=e.contact_id),
            e.id,
        )
    return finish(db, key, user, "training", "Rescheduled", sid)


class Enrol(Input):
    contact_id: int


@router.post("/{key}/sessions/{sid}/enrol")
def enrol(key: int, sid: int, data: Enrol, db: DB, user: Employee):
    s = session(db, user, key, sid)
    c = one(db, contacts, id=data.contact_id, account_id=key)
    require(
        c and c.email and s.state == "Scheduled",
        "Select a contact with email for a scheduled session",
        422,
    )
    eid = add(
        db,
        t.enrolments,
        session_id=sid,
        account_id=key,
        contact_id=c.id,
        attendance="Pending",
    )
    invite(db, key, user, s, c, eid)
    return finish(db, key, user, "training", "Enrolled", eid, id=eid)


class Delivery(Input):
    topics: list[str]
    attendance: dict[int, Literal["Present", "Absent"]]
    complete: bool = False


@router.post("/{key}/sessions/{sid}/progress")
def progress(key: int, sid: int, data: Delivery, db: DB, user: Employee):
    s = session(db, user, key, sid)
    require(
        s.state == "Scheduled" and s.starts_at <= now(),
        "Session must have started and still be open",
        409,
    )
    people = many(db, t.enrolments, session_id=sid)
    require(
        people and {e.id for e in people} == set(data.attendance),
        "Record attendance for each participant",
        422,
    )
    topics = set(one(db, t.programs, id=s.program_id).topics)
    require(
        set(data.topics) <= topics
        and (not data.complete or set(data.topics) == topics),
        "Complete all required topics",
        409,
    )
    for e in people:
        status = data.attendance[e.id]
        change(db, t.enrolments, e.id, attendance=status)
        if data.complete:
            draft(
                db,
                key,
                user,
                "training",
                "Assessment ready"
                if status == "Present"
                else "Reschedule your training",
                "Please contact your trainer for your individual learning access or a new session.",
                f"attendance-{e.id}",
                one(db, contacts, id=e.contact_id).email,
            )
    change(
        db,
        t.sessions,
        sid,
        completed_topics=sorted(set(data.topics)),
        state="Delivered" if data.complete else "Scheduled",
    )
    return finish(db, key, user, "training", "Delivery updated", sid)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


@router.post("/{key}/participants/{eid}/access")
def access(key: int, eid: int, db: DB, user: Employee, revoke: bool = False):
    e = one(db, t.enrolments, id=eid, account_id=key)
    require(e, "Unknown participant", 404)
    session(db, user, key, e.session_id)
    token = secrets.token_urlsafe(32)
    change(
        db,
        t.enrolments,
        eid,
        access_digest=None if revoke else digest(token),
        expires=now() + timedelta(days=7),
    )
    return finish(
        db,
        key,
        user,
        "training",
        "Access revoked" if revoke else "Access issued",
        eid,
        token=None if revoke else token,
    )


def learner(db, token):
    e = (
        db.execute(
            select(t.enrolments)
            .filter_by(access_digest=digest(token))
            .with_for_update()
        )
        .mappings()
        .first()
    )
    require(
        e and e.expires > now() and db.get(Account, e.account_id).status != "inactive",
        "Expired or invalid learning link",
        401,
    )
    s = one(db, t.sessions, id=e.session_id)
    return e, s, one(db, t.programs, id=s.program_id)


def resources(db, sid):
    f = t.files.c
    return (
        db.execute(select(f.id, f.filename).where(f.session_id == sid)).mappings().all()
    )


@router.get("/portal")
def portal(db: DB, x_learner: str = Header()):
    e, s, p = learner(db, x_learner)
    attempts = many(db, t.attempts, enrolment_id=e.id)
    return dict(
        name=one(db, contacts, id=e.contact_id).name,
        program=p.name,
        material=p.material,
        topics=p.topics,
        files=resources(db, s.id),
        starts_at=s.starts_at,
        location=s.location,
        attendance=e.attendance,
        delivered=s.state == "Delivered",
        minutes=p.minutes,
        limit=p.attempt_limit,
        pass_mark=p.pass_mark,
        certificate=e.certificate,
        passed_at=e.passed_at,
        rating=e.rating,
        scores=[a.score for a in attempts],
        deadline=e.started + timedelta(minutes=p.minutes) if e.started else None,
        questions=[
            {"prompt": q["prompt"], "choices": q["choices"]} for q in p.questions
        ]
        if e.started
        else [],
    )


@router.get("/portal/files/{fid}")
def file(fid: int, db: DB, x_learner: str = Header()):
    e, s, p = learner(db, x_learner)
    row = one(db, t.files, id=fid, session_id=s.id)
    require(row, "Resource unavailable", 404)
    return download(row)


class ResponseData(Input):
    action: Literal["start", "submit", "feedback"]
    answers: list[int] = Field(default_factory=list, max_length=50)
    rating: int | None = Field(None, ge=1, le=5)
    feedback: str = Field("", max_length=1000)


@router.post("/portal")
def respond(data: ResponseData, db: DB, x_learner: str = Header()):
    e, s, p = learner(db, x_learner)
    require(
        e.attendance == "Present" and s.state == "Delivered",
        "Attendance and delivery required",
        409,
    )
    if data.action == "feedback":
        require(data.rating and not e.rating, "One rating per participant", 409)
        change(db, t.enrolments, e.id, rating=data.rating, feedback=data.feedback)
    else:
        attempts = many(db, t.attempts, enrolment_id=e.id)
        require(
            not e.certificate and len(attempts) < p.attempt_limit,
            "Assessment closed",
            409,
        )
        expired = e.started and now() > e.started + timedelta(minutes=p.minutes)
        if data.action == "start" and not expired:
            require(not e.started, "Assessment already running", 409)
            change(db, t.enrolments, e.id, started=now())
        else:
            require(
                e.started and (expired or len(data.answers) == len(p.questions)),
                "Start and answer every question",
                422,
            )
            score = (
                0
                if expired
                else 100
                * sum(q["answer"] == a for q, a in zip(p.questions, data.answers))
                // len(p.questions)
            )
            add(
                db,
                t.attempts,
                account_id=e.account_id,
                enrolment_id=e.id,
                answers=data.answers,
                score=score,
            )
            change(db, t.enrolments, e.id, started=None)
            passed = score >= p.pass_mark
            if passed:
                change(
                    db,
                    t.enrolments,
                    e.id,
                    certificate=f"MCT-{e.id:08d}",
                    passed_at=now(),
                )
            draft(
                db,
                e.account_id,
                None,
                "training",
                "Certificate ready" if passed else "Training follow-up",
                "View your result in the learning portal. Contact your trainer if you need further help.",
                f"attempt-{e.id}-{len(attempts)}",
                one(db, contacts, id=e.contact_id).email,
            )
    return finish(db, e.account_id, None, "training", "Learner " + data.action, e.id)
