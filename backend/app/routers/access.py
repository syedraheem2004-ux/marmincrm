"""Employee activation and password recovery. Links are bound to session version."""

from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import logging
import os
import smtplib
import ssl

import jwt
from app.core.solo import admitted
from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel, EmailStr, Field, SecretStr
from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password, verify_password
from app.database.connection import SessionLocal
from app.models import User
from app.routers.success import DB, require

router = APIRouter(prefix="/api/v1/auth")


def local_capture():
    return settings.APP_ENV in ("development", "test") and os.getenv(
        "CRM_LOCAL_SMTP_PORT"
    )


def send_link(user, invite=False):
    now = datetime.now(timezone.utc)
    origin = (
        os.getenv("CRM_WEB_ORIGIN", "http://127.0.0.1:5173")
        if local_capture()
        else os.environ["CRM_WEB_ORIGIN"]
    ).rstrip("/")
    local = local_capture()
    if settings.APP_ENV == "staging" and not origin.startswith("https://"):
        raise ValueError("Staging requires HTTPS")
    if (
        settings.APP_ENV != "test"
        and not origin.startswith("https://")
        and origin not in ("http://localhost:5173", "http://127.0.0.1:5173")
    ):
        raise ValueError("Invalid public origin")
    token = jwt.encode(
        dict(
            sub=str(user.id),
            type="password",
            ver=user.session_version,
            sent=now.isoformat(),
            exp=now + timedelta(minutes=30),
        ),
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    user.reset_sent = now
    mail = EmailMessage()
    mail["Subject"] = (
        "Activate your Marmin Connect account"
        if invite
        else "Reset your Marmin Connect password"
    )
    mail["To"] = user.email
    mail["From"] = "test@example.com" if local else os.environ["CRM_MAIL_FROM"]
    mail.set_content(
        f"{mail['Subject']} within 30 minutes. Use this link once:\n{origin}/login#password={token}\nIf unexpected, ignore this email."
    )
    if local:
        with smtplib.SMTP("127.0.0.1", int(local), timeout=8) as smtp:
            smtp.send_message(mail)
        return
    if settings.APP_ENV == "test":
        raise ValueError("Test SMTP capture required")
    with smtplib.SMTP(
        os.environ["CRM_SMTP_HOST"], int(os.getenv("CRM_SMTP_PORT", "587")), timeout=8
    ) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        smtp.login(os.environ["CRM_SMTP_USER"], os.environ["CRM_SMTP_PASSWORD"])
        smtp.send_message(mail)


class Address(BaseModel):
    email: EmailStr


def recover(email):
    with SessionLocal() as db:
        user = db.scalar(
            select(User).where(User.email == email, User.is_active).with_for_update()
        )
        if not user or not admitted(db,user) or (
            user.reset_sent
            and datetime.now(timezone.utc) - user.reset_sent < timedelta(minutes=1)
        ):
            return
        try:
            send_link(user)
            db.commit()
        except Exception:
            logging.error("Password email unavailable. Check SMTP configuration.")


@router.post("/forgot")
def forgot(data: Address, tasks: BackgroundTasks):
    tasks.add_task(recover, data.email.lower())
    return {"accepted": True}


class Password(BaseModel):
    password: SecretStr = Field(min_length=12, max_length=128)


class First(Password, Address):
    initial: SecretStr = Field(max_length=128)


class Reset(Password):
    token: SecretStr = Field(max_length=2048)


def save(db, user, data):
    new = data.password.get_secret_value()
    require(
        not verify_password(new, user.password_hash), "Choose a different password", 422
    )
    user.password_hash = hash_password(new)
    user.initial_login = False
    user.reset_sent = None
    db.commit()
    return {"changed": True}


@router.post("/first")
def first(data: First, db: DB):
    user = db.scalar(
        select(User).where(User.email == data.email.lower()).with_for_update()
    )
    require(
        user
        and user.is_active
        and admitted(db,user)
        and user.initial_login
        and verify_password(data.initial.get_secret_value(), user.password_hash),
        "Invalid initial login",
        400,
    )
    return save(db, user, data)


@router.post("/reset")
def reset(data: Reset, db: DB):
    invalid = HTTPException(400, "Expired or invalid link. Request another email.")
    try:
        claims = jwt.decode(
            data.token.get_secret_value(),
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["exp"]},
        )
        if claims.get("type") != "password":
            raise invalid
        user = db.get(User, int(claims["sub"]), with_for_update=True)
        if not (
            user
            and user.is_active
        and admitted(db,user)
            and user.session_version == claims["ver"]
            and user.reset_sent
            and user.reset_sent.astimezone(timezone.utc).isoformat() == claims["sent"]
        ):
            raise invalid
    except (jwt.InvalidTokenError, KeyError, ValueError, TypeError):
        raise invalid
    return save(db, user, data)
