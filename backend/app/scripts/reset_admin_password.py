from getpass import getpass

from app.core.config import settings
from app.core.security import hash_password
from app.database.connection import SessionLocal
from app.models.user import User
from app.models.role import Role


def reset_admin_password():

    if settings.APP_ENV != "development":
        raise RuntimeError("Development environment required.")

    if settings.DB_HOST not in (
        "localhost", "127.0.0.1", "::1"
    ):
        raise RuntimeError("Local database required.")

    db = SessionLocal()

    try:
        user = db.get(User, 1)

        if user is None:
            raise RuntimeError("Administrator not found.")

        role = db.get(Role, user.role_id)

        if role is None or role.name != "Super Admin":
            raise RuntimeError("User is not a Super Admin.")

        print(f"Administrator: {user.email}")

        confirmation = input(
            "Type RESET to continue: "
        )

        if confirmation != "RESET":
            print("Cancelled.")
            return

        password = getpass("Enter new password: ")
        confirm = getpass("Confirm new password: ")

        if len(password) < 12:
            raise ValueError(
                "Password must have at least 12 characters."
            )

        if password != confirm:
            raise ValueError("Passwords do not match.")

        user.password_hash = hash_password(password)

        db.commit()

        print("Administrator password updated successfully.")

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    reset_admin_password()