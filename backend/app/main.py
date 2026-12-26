
import logging
import os
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from fastapi import FastAPI, HTTPException

from fastapi.middleware.cors import (
    CORSMiddleware,
)

from sqlalchemy import text

from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings

from app.database.connection import engine

from app.routers import operations, communications, learning, revenue
from app.routers.insights import router as insights_router
from app.routers.success import router as success_router
from app.routers.work import router as work_router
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

ui = "static" if settings.APP_ENV == "staging" else (os.getenv("TEST_UI") if settings.APP_ENV=="test" else None)
app = FastAPI(
    openapi_url=None if ui else "/openapi.json",
    title=settings.APP_NAME,
    description=(
        "Internal CRM and Customer Onboarding System"
    ),
    version=settings.APP_VERSION,
)


# ==========================================
# CORS CONFIGURATION
# ==========================================

@app.exception_handler(RequestValidationError)
async def validation_error(request, exc):
    # Never echo submitted passwords, file contents or other request values.
    safe = [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": safe})


app.add_middleware(
    CORSMiddleware,
    allow_origins=[] if settings.APP_ENV=="staging" else [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        *(["http://127.0.0.1:5189"] if settings.APP_ENV=="test" else []),
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==========================================
# REGISTER API ROUTERS
# ==========================================

@app.middleware("http")
async def private_responses(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/v1/"):
        response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(auth_router)
for module in (communications, learning, revenue, operations):
    app.include_router(module.router)

app.include_router(admin_router)

app.include_router(accounts_router)

app.include_router(leads_router)

app.include_router(opportunities_router)
app.include_router(insights_router)
app.include_router(work_router)
app.include_router(success_router)


# ==========================================
# ROOT ENDPOINT
# ==========================================

if ui:
    from app.staging_web import mount_ui
    mount_ui(app,ui)


@app.get("/status" if ui else "/")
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
