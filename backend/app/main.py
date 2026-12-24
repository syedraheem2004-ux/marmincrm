
import logging

from fastapi import FastAPI, HTTPException

from fastapi.middleware.cors import (
    CORSMiddleware,
)

from sqlalchemy import text

from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings

from app.database.connection import engine

from app.routers.auth import (
    router as auth_router,
)

from app.routers.admin import (
    router as admin_router,
)

from app.routers.accounts import (
    router as accounts_router,
)

from app.routers.leads import (
    router as leads_router,
)

from app.routers.opportunities import (
    router as opportunities_router,
)


# ==========================================
# LOGGING
# ==========================================

logger = logging.getLogger(__name__)


# ==========================================
# FASTAPI APPLICATION
# ==========================================

app = FastAPI(
    title=settings.APP_NAME,
    description=(
        "Internal CRM and Customer Onboarding System"
    ),
    version=settings.APP_VERSION,
)


# ==========================================
# CORS CONFIGURATION
# ==========================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==========================================
# REGISTER API ROUTERS
# ==========================================

app.include_router(auth_router)

app.include_router(admin_router)

app.include_router(accounts_router)

app.include_router(leads_router)

app.include_router(opportunities_router)


# ==========================================
# ROOT ENDPOINT
# ==========================================

@app.get("/")
def home():

    return {
        "application": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "status": "running",
    }


# ==========================================
# APPLICATION HEALTH CHECK
# ==========================================

@app.get("/health")
def health_check():

    return {
        "status": "healthy",
    }


# ==========================================
# DATABASE HEALTH CHECK
# ==========================================

@app.get("/health/database")
def database_health():

    try:

        with engine.connect() as connection:

            connection.execute(
                text("SELECT 1")
            )

        return {
            "status": "healthy",
            "database": "PostgreSQL",
            "connection": "successful",
        }

    except SQLAlchemyError:

        logger.exception(
            "Database connection failed"
        )

        raise HTTPException(
            status_code=503,
            detail="Database connection failed",
        )
