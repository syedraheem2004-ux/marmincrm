"""Single-operator policy shared by login, recovery and session checks."""

from sqlalchemy import select
from app.core.config import settings
from app.models import User, Role


def admitted(db, user):
    if not settings.SINGLE_ADMIN:
        return True
    if db.get(Role, user.role_id).name != "Super Admin":
        return False
    if settings.SINGLE_ADMIN_ID:
        return user.id == settings.SINGLE_ADMIN_ID
    ids = db.scalars(
        select(User.id)
        .join(Role, User.role_id == Role.id)
        .where(User.is_active, Role.name == "Super Admin")
        .limit(2)
    ).all()
    return ids == [user.id]
