"""Bootstrap only an isolated UAT database. Never reset an existing login."""

import os

import uvicorn
from alembic import command
from alembic.config import Config
from app.core.config import settings
from app.core.security import hash_password
from app.database.connection import SessionLocal, engine
from app.models import Account, Role, User
from app.models.lifecycle import contacts
from app.scripts.seed_roles import seed_roles
from sqlalchemy import select, text


def seed_demo(password):
    with SessionLocal.begin() as db:
        db.execute(text("SELECT pg_advisory_xact_lock(480060)"))
        if db.scalar(select(User.id).limit(1)):
            return
        if len(password) < 20 or password == settings.JWT_SECRET_KEY:
            raise RuntimeError(
                "Set a separate random UAT admin password of at least 20 characters"
            )
        roles = {r.name: r.id for r in db.scalars(select(Role))}
        admin = User(
            full_name="UAT Administrator",
            email="admin@marmin.example.com",
            role_id=roles["Super Admin"],
            password_hash=hash_password(password),
            is_active=True,
        )
        db.add(admin)
        db.flush()
        for name, country in [
            ("Demo Gulf Trading", "UAE"),
            ("Demo Global Services", "India"),
        ]:
            account = Account(
                company_name=name, country=country, owner_id=admin.id, status="prospect"
            )
            db.add(account)
            db.flush()
            db.execute(
                contacts.insert().values(
                    account_id=account.id,
                    name="Demo Learner",
                    email=f"learner{account.id}@example.com",
                    phone="",
                    position="Tester",
                )
            )


def main():
    if settings.APP_ENV != "staging":
        raise RuntimeError("This entry point is for staging only")
    password = os.environ.pop("UAT_ADMIN_PASSWORD", "")
    with engine.connect() as conn:
        if conn.scalar(text("select current_database()")) != "marmin_uat":
            raise RuntimeError("Unexpected database")
        conn.execute(text("SELECT pg_advisory_lock(480059)"))
        try:
            cfg = Config("alembic.ini")
            command.upgrade(cfg, "head")
            seed_roles()
            seed_demo(password)
        finally:
            conn.execute(text("SELECT pg_advisory_unlock(480059)"))
    engine.dispose()
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=int(os.getenv("PORT", "10000")),
        access_log=False,
    )


if __name__ == "__main__":
    main()
