"""Same-origin UAT web client, isolated from the API route namespace."""

import asyncio
import time
from collections import deque
from pathlib import Path

from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles


def mount_ui(app, folder):
    root = Path(folder).resolve()
    index = root / "index.html"
    if not index.is_file():
        raise RuntimeError("Missing UAT client build")
    app.mount("/assets", StaticFiles(directory=root / "assets"), name="assets")
    attempts = deque()
    limit = asyncio.Semaphore(2)

    @app.middleware("http")
    async def protect(request, call_next):
        path = request.url.path
        if request.method == "POST" and path.startswith("/api/v1/auth/"):
            # Aggregate ceiling for the single free replica. No spoofable proxy headers.
            now = time.monotonic()
            while attempts and now - attempts[0] >= 60:
                attempts.popleft()
            if len(attempts) >= 40:
                return JSONResponse(
                    {"detail": "Try again in a minute"},
                    429,
                    headers={"Retry-After": "60", "Cache-Control": "no-store"},
                )
            attempts.append(now)
            async with limit:
                response = await call_next(request)
        else:
            response = await call_next(request)
        response.headers.update(
            {
                "X-Frame-Options": "DENY",
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
                "X-Robots-Tag": "noindex, nofollow",
                "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
            }
        )
        return response

    @app.get("/favicon.svg", include_in_schema=False)
    def icon():
        return FileResponse(root / "favicon.svg")

    def spa():
        return FileResponse(index, headers={"Cache-Control": "no-store"})

    for page in (
        "",
        "login",
        "dashboard",
        "my-work",
        "tasks",
        "settings",
        "accounts",
        "projects",
        "billing",
        "onboarding",
        "support",
        "reports",
        "administration",
        "operations",
    ):
        app.add_api_route(
            "/" + page, spa, methods=["GET", "HEAD"], include_in_schema=False
        )
