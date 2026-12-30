import jwt
from app.core.solo import admitted
from app.core.config import settings
from app.database.connection import get_db
from app.models.role import Role
from app.models.user import User
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text
from sqlalchemy.orm import Session

security = HTTPBearer(auto_error=False)


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db),
):

    unauthorized = HTTPException(
        status_code=401,
        detail="Invalid or expired access token",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if credentials is None:
        raise unauthorized

    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["sub", "exp", "iat", "type"]},
        )

        if payload.get("type") != "access":
            raise unauthorized

        user_id = int(payload["sub"])

        if user_id <= 0:
            raise unauthorized

    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise unauthorized

    user = db.get(User, user_id)

    if (
        user is None
        or not user.is_active
        or not admitted(db,user)
        or payload.get("ver", 0) != user.session_version
    ):
        raise unauthorized

    if db.get(Role, user.role_id).name in (
        "Platform Trainer",
        "Training Manager",
    ) and not (
        request.url.path.startswith("/api/v1/ops/")
        or request.url.path == "/api/v1/auth/me"
    ):
        raise HTTPException(403, "Training workspace only")
    db.execute(
        text("SELECT set_config('crm.actor', :actor, true)"), {"actor": str(user.id)}
    )
    return user


def require_roles(*allowed_roles):

    def check_role(
        current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
    ):

        role = db.get(Role, current_user.role_id)

        if role is None or role.name not in allowed_roles:
            raise HTTPException(status_code=403, detail="Insufficient permissions")

        return current_user

    return check_role
