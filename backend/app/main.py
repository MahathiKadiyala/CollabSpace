import logging

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from .database import CORS_ORIGINS, engine
from .routers.account import router as account_router
from .routers.live import router as live_router
from .routers.auth import router as auth_router
from .routers.projects import router as projects_router
from .routers.tasks import router as tasks_router
from .routers.users import router as users_router
from .routers.collaboration import router as collaboration_router
from .routers.dashboard import router as dashboard_router
from .routers.notifications import router as notifications_router
from .routers.activity import router as activity_router

logger = logging.getLogger(__name__)

app = FastAPI(
    title="CollabSpace API",
    description="Backend API for CollabSpace",
    version="0.1.0",
)


@app.exception_handler(RequestValidationError)
async def sanitized_validation_error(request: Request, error: RequestValidationError):
    errors = [
        {key: value for key, value in item.items() if key != "input"}
        for item in error.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": jsonable_encoder(errors)})


app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-CSRF-Token"],
)

app.include_router(live_router)
app.include_router(account_router)
app.include_router(auth_router)
app.include_router(users_router)
app.include_router(projects_router)
app.include_router(tasks_router)
app.include_router(collaboration_router)
app.include_router(dashboard_router)
app.include_router(notifications_router)
app.include_router(activity_router)


@app.get("/api/health")
def health_check():
    """Liveness probe; database availability is checked by /api/health/ready."""
    return {"status": "ok"}


@app.get("/api/health/ready")
def readiness_check():
    """Return ready only when a lightweight database query succeeds."""
    if engine is None:
        return JSONResponse(status_code=503, content={"status": "not_ready"})

    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        logger.warning("Database readiness probe failed")
        return JSONResponse(status_code=503, content={"status": "not_ready"})
    return {"status": "ready"}
