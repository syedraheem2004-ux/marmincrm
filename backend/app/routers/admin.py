
from fastapi import APIRouter, Depends

from app.models.user import User
from app.dependencies.auth import require_roles


router = APIRouter(
    prefix="/api/v1/admin",
    tags=["Administration"]
)


@router.get("/dashboard")
def admin_dashboard(
    current_user: User = Depends(
        require_roles("Super Admin")
    )
):

    return {
        "message": "Welcome to Marmin Connect",
        "administrator": current_user.full_name,
        "access": "granted"
    }
