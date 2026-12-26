import hashlib
import hmac
from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from ..database import CSRF_COOKIE_NAME, CORS_ORIGINS, SESSION_COOKIE_NAME, get_db
from ..models.auth_session import AuthSession
from ..models.project import Project
from ..models.project_member import ProjectMember
from ..models.user import User


@dataclass
class AuthenticatedSession:
    record: AuthSession
    user: User


def _unauthorized():
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required",
        headers={"WWW-Authenticate": "Cookie"},
    )


def require_csrf(request: Request):
    origin = request.headers.get("origin")
    if origin not in CORS_ORIGINS:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid request origin")

    cookie_token = request.cookies.get(CSRF_COOKIE_NAME)
    header_token = request.headers.get("X-CSRF-Token")
    if not cookie_token or not header_token or not hmac.compare_digest(cookie_token, header_token):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid CSRF token")


def _token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def get_active_session(
    request: Request,
    database: Session = Depends(get_db),
) -> AuthenticatedSession:
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        require_csrf(request)

    token = request.cookies.get(SESSION_COOKIE_NAME)
    return authenticate_cookie(token, database)


def authenticate_cookie(token: str | None, database: Session) -> AuthenticatedSession:
    if not token:
        raise _unauthorized()

    session = database.query(AuthSession).filter(AuthSession.token_hash == _token_digest(token)).first()
    if session is None:
        raise _unauthorized()

    expires_at = session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= datetime.now(timezone.utc):
        raise _unauthorized()

    user = database.get(User, session.user_id)
    if user is None:
        raise _unauthorized()

    return AuthenticatedSession(record=session, user=user)


def get_current_user(active: AuthenticatedSession = Depends(get_active_session)) -> User:
    return active.user


def get_project(project_id: int, database: Session) -> Project:
    project = database.get(Project, project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return project


def require_project_access(
    project_id: int,
    user: User,
    database: Session,
    *,
    owner_only: bool = False,
    write: bool = False,
) -> Project:
    project = get_project(project_id, database)
    if project.owner_id == user.id:
        return project
    if owner_only:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Project owner permission required")

    membership = database.query(ProjectMember).filter(
        ProjectMember.project_id == project_id,
        ProjectMember.user_id == user.id,
    ).first()
    if membership is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Project membership required")
    if write and membership.role.strip().lower() == "viewer":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Project write permission required")
    return project


def require_project_participant(project_id: int, user_id: int, database: Session):
    project = get_project(project_id, database)
    if project.owner_id == user_id:
        return
    membership = database.query(ProjectMember).filter(
        ProjectMember.project_id == project_id,
        ProjectMember.user_id == user_id,
    ).first()
    if membership is None or membership.role.strip().lower() == "viewer":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Assignee must be an owner or project member",
        )
