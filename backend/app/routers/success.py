"""Shared employee access checks and contact creation."""

from typing import Annotated

from app.database.connection import get_db
from app.dependencies.auth import get_current_user
from app.models import Account, Role, User
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import text
from sqlalchemy.orm import Session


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


class Contact(Input):
    name: str = Field(min_length=1, max_length=150)
    email: EmailStr | None = None
    phone: str = Field("", max_length=50)
    position: str = Field("", max_length=100)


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
