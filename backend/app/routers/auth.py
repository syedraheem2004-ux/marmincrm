from app.core.config import settings
from app.core.solo import admitted
from app.dependencies.auth import get_current_user
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User
from app.models.role import Role

from app.schemas.auth import (
    LoginRequest,
    LoginResponse,
    UserResponse
)

from app.core.security import (
    verify_password,
    create_access_token,
    hash_password
)


router = APIRouter(
    prefix="/api/v1/auth",
    tags=["Authentication"]
)

DUMMY_HASH = hash_password("dummy-password-for-timing")


@router.post("/login", response_model=LoginResponse)
def login(
    request: LoginRequest,
    db: Session = Depends(get_db)
):

    user = db.scalar(
        select(User).where(
            User.email == request.email.lower()
        )
    )

    password_valid = verify_password(
        request.password,
        user.password_hash if user else DUMMY_HASH
    )

    if not user or not password_valid or not user.is_active or not admitted(db,user):
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password"
        )

    role = db.get(Role, user.role_id)

    if role is None:
        raise HTTPException(
            status_code=403,
            detail="No role assigned"
        )

    if user.initial_login:
        raise HTTPException(403, "Change initial password")

    access_token = create_access_token(user.id, user.session_version)

    return LoginResponse(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse(
            id=user.id,
            full_name=user.full_name,
            email=user.email,
            role=role.name, single_admin=settings.SINGLE_ADMIN
        )
    )

@router.get("/me", response_model=UserResponse)
def get_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):

    role = db.get(Role, current_user.role_id)

    if role is None:
        raise HTTPException(
            status_code=403,
            detail="No role assigned"
        )

    return UserResponse(
        id=current_user.id,
        full_name=current_user.full_name,
        email=current_user.email,
        role=role.name, single_admin=settings.SINGLE_ADMIN
    )
