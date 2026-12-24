from getpass import getpass

from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password
from app.database.connection import SessionLocal
from app.models.role import Role
from app.models.user import User


TEST_USERS = [
    {
        "full_name": "Test Sales Executive",
        "email": "sales.test@example.com",
        "role": "Sales Executive",
    },
    {
        "full_name": "Test Sales Manager",
        "email": "manager.test@example.com",
        "role": "Sales Manager",
    },
    {
        "full_name": "Test Support Engineer",
        "email": "support.test@example.com",
        "role": "Support Engineer",
    },
]


def create_test_users():

    if settings.APP_ENV != "development":
        print("This script is restricted to development.")
        return

    if settings.DB_HOST not in ("localhost", "127.0.0.1", "::1"):
        print("This script requires a local database.")
        return

    db = SessionLocal()

    try:
        for test_user in TEST_USERS:

            existing_user = db.scalar(
                select(User).where(
                    User.email == test_user["email"]
                )
            )

            if existing_user:
                print(
                    f"SKIPPED: {test_user['email']} "
                    "already exists."
                )
                continue

            role = db.scalar(
                select(Role).where(
                    Role.name == test_user["role"]
                )
            )

            if role is None:
                raise RuntimeError(
                    f"Role not found: {test_user['role']}"
                )

            print("\nCreating test employee")
            print(f"Name: {test_user['full_name']}")
            print(f"Email: {test_user['email']}")
            print(f"Role: {test_user['role']}")

            while True:

                password = getpass(
                    "Enter password (minimum 12 characters): "
                )

                if len(password) < 12:
                    print("Password is too short.")
                    continue

                confirm_password = getpass(
                    "Confirm password: "
                )

                if password != confirm_password:
                    print("Passwords do not match.")
                    continue

                break

            user = User(
                full_name=test_user["full_name"],
                email=test_user["email"],
                password_hash=hash_password(password),
                role_id=role.id,
                is_active=True,
            )

            db.add(user)
            db.flush()

            print(
                f"CREATED: {user.email} "
                f"| User ID: {user.id}"
            )

        db.commit()

        print("\nTest employee setup completed.")

    except Exception as error:
        db.rollback()
        print(f"Setup failed: {error}")
        raise

    finally:
        db.close()


if __name__ == "__main__":
    create_test_users()