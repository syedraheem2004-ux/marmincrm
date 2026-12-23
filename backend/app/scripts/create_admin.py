
from getpass import getpass

from sqlalchemy import select
from email_validator import validate_email, EmailNotValidError

from app.database.connection import SessionLocal
from app.models.role import Role
from app.models.user import User
from app.core.security import hash_password


def create_admin():

    full_name = input("Enter full name: ").strip()

    if not full_name or len(full_name) > 150:
        print("Enter a valid full name.")
        return

    try:
        email = validate_email(
            input("Enter email: ").strip(),
            check_deliverability=False
        ).normalized.lower()

    except EmailNotValidError:
        print("Invalid email address.")
        return

    password = getpass("Enter password: ")
    confirm_password = getpass("Confirm password: ")

    if password != confirm_password:
        print("Passwords do not match.")
        return

    if len(password) < 12:
        print("Password must contain at least 12 characters.")
        return

    with SessionLocal() as db:

        existing_user = db.scalar(
            select(User).where(User.email == email)
        )

        if existing_user:
            print("User already exists.")
            return

        role = db.scalar(
            select(Role).where(Role.name == "Super Admin")
        )

        if role is None:
            print("Run seed_roles.py first.")
            return

        admin = User(
            full_name=full_name,
            email=email,
            password_hash=hash_password(password),
            role_id=role.id,
            is_active=True
        )

        db.add(admin)
        db.commit()

        print("Super Admin created successfully.")


if __name__ == "__main__":
    create_admin()
