"""Personal workspace. Reuse existing customer interactions for dated follow-ups."""

from datetime import date, datetime, time, timezone, timedelta
from typing import Literal
import json

from fastapi import APIRouter
from pydantic import Field, SecretStr
from sqlalchemy import select
from app.core.config import settings
from app.core.security import verify_password
from app.models import Account
from app.models.lifecycle import interactions as log
from app.models.projects import projects
from app.routers.success import DB, Employee, Input, require, rows
from app.routers.access import Password, save

router = APIRouter(prefix="/api/v1/personal")
KIND = "Personal follow-up"


class Task(Input):
    account_id: int = Field(gt=0)
    project: str = ""
    title: str = Field(min_length=1, max_length=240)
    due: date
    priority: Literal["High", "Normal", "Low"] = "Normal"
    waiting: bool = False
    notes: str = Field(default="", max_length=1500)
    repeat: int = Field(0, ge=0, le=365)


class Edit(Input):
    version: int
    done: bool = False
    task: Task | None = None


def values(data, user, version):
    require(2000 <= data.due.year <= 9998, "Choose a valid follow-up date", 422)
    return dict(
        author=user.id,
        account_id=data.account_id,
        kind=KIND,
        note=json.dumps(dict(data.model_dump(mode="json"), version=version)),
        scheduled_at=datetime.combine(data.due, time(), tzinfo=timezone.utc),
    )


def validate(db, data):
    customer = db.get(Account, data.account_id)
    require(
        customer and customer.status != "inactive", "Select an active customer", 422
    )
    if data.project:
        require(
            db.scalar(
                select(projects.c.code).filter_by(
                    code=data.project, account_id=data.account_id
                )
            ),
            "Project does not belong to this customer",
            422,
        )


@router.get("/tasks")
def tasks(db: DB, user: Employee):
    require(settings.SINGLE_ADMIN)
    records = db.execute(
        select(log)
        .where(log.c.kind == KIND, log.c.author == user.id)
        .order_by(log.c.scheduled_at, log.c.id)
    )
    return [dict(**json.loads(r.note), id=r.id, done=r.done) for r in records]


@router.post("/tasks")
def add(data: Task, db: DB, user: Employee):
    require(settings.SINGLE_ADMIN)
    validate(db, data)
    key = db.scalar(log.insert().values(**values(data, user, 1)).returning(log.c.id))
    db.commit()
    return {"id": key}


@router.patch("/tasks/{key}")
def edit(key: int, data: Edit, db: DB, user: Employee):
    require(settings.SINGLE_ADMIN)
    row = db.execute(
        select(log).filter_by(id=key, author=user.id, kind=KIND).with_for_update()
    ).first()
    require(row, "Task unavailable", 404)
    old = json.loads(row.note)
    require(
        not row.done and old.pop("version") == data.version,
        "Task already changed. Refresh first.",
        409,
    )
    task = data.task or Task.model_validate(old)
    validate(db, task)
    db.execute(
        log.update()
        .where(log.c.id == key)
        .values(**values(task, user, data.version + 1), done=data.done)
    )
    if data.done and task.repeat:
        task.due = max(date.today(), task.due) + timedelta(days=task.repeat)
        db.execute(log.insert().values(**values(task, user, 1)))
    db.commit()
    return {"updated": True}


class Credentials(Password):
    current: SecretStr = Field(max_length=1024)


@router.post("/password")
def change(data: Credentials, db: DB, user: Employee):
    require(settings.SINGLE_ADMIN)
    db.refresh(user, with_for_update=True)
    require(
        verify_password(data.current.get_secret_value(), user.password_hash),
        "Current password is incorrect",
        400,
    )
    return save(db, user, data)


@router.get("/history")
def history(db: DB, user: Employee):
    require(settings.SINGLE_ADMIN)
    return rows(
        db,
        "SELECT recorded_at,operation,resource,record_id FROM audit_log ORDER BY id DESC LIMIT 100",
    )
