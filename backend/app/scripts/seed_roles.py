
from sqlalchemy import select

from app.database.connection import SessionLocal
from app.models.role import Role


DEFAULT_ROLES = [
    ("Super Admin", "Complete system administration"),
    ("Sales Manager", "Manage sales teams and pipeline"),
    ("Sales Executive", "Manage leads and opportunities"),
    ("Account Manager", "Manage customer relationships"),
    ("Implementation Engineer", "Manage customer onboarding"),
    ("Support Engineer", "Manage customer support tickets"),
    ("Management", "Access reports and dashboards")
]


def seed_roles():

    with SessionLocal() as db:

        for name, description in DEFAULT_ROLES:

            existing_role = db.scalar(
                select(Role).where(Role.name == name)
            )

            if existing_role is None:

                role = Role(
                    name=name,
                    description=description
                )

                db.add(role)
                print(f"Created role: {name}")

            else:
                print(f"Role already exists: {name}")

        db.commit()

    print("Role initialization completed.")


if __name__ == "__main__":
    seed_roles()
