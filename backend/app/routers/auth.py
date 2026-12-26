import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from fastapi.responses import JSONResponse
from fastapi import BackgroundTasks, APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .account import issue, consume
from ..core.security import hash_password, verify_password
from ..database import (
    CSRF_COOKIE_NAME,
    SESSION_COOKIE_NAME,
    SESSION_COOKIE_SECURE,
    SESSION_TTL_SECONDS,
    get_db,
)
from ..dependencies.auth import AuthenticatedSession, get_active_session, require_csrf
from ..dependencies.rate_limit import auth_rate_limit
from ..models.auth_session import AuthSession
from ..models.user import User
from ..schemas.auth import AuthSessionResponse, CsrfResponse, LoginRequest, RefreshResponse, SignupRequest
from ..schemas.user import UserResponse

router = APIRouter(prefix="/api/auth", tags=["authentication"])


def _token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _set_session_cookie(response: Response, token: str):
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        secure=SESSION_COOKIE_SECURE,
        samesite="lax",
        path="/",
    )


def _session_response(user: User, expires_at: datetime) -> AuthSessionResponse:
    return AuthSessionResponse(user=UserResponse.model_validate(user), expires_at=expires_at)


def _create_session(user: User, response: Response, database: Session) -> AuthSessionResponse:
    token = secrets.token_urlsafe(48)
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=SESSION_TTL_SECONDS)
    session = AuthSession(
        user_id=user.id,
        token_hash=_token_digest(token),
        expires_at=expires_at,
    )
    database.add(session)
    database.commit()
    _set_session_cookie(response, token)
    response.headers["Cache-Control"] = "no-store"
    return _session_response(user, expires_at)


@router.get("/csrf", response_model=CsrfResponse)
def get_csrf_token(request: Request, response: Response):
    token = request.cookies.get(CSRF_COOKIE_NAME) or secrets.token_urlsafe(32)
    if request.cookies.get(CSRF_COOKIE_NAME) != token:
        response.set_cookie(
            key=CSRF_COOKIE_NAME,
            value=token,
            max_age=SESSION_TTL_SECONDS,
            httponly=False,
            secure=SESSION_COOKIE_SECURE,
            samesite="strict",
            path="/",
        )
    response.headers["Cache-Control"] = "no-store"
    return CsrfResponse(csrf_token=token)


@router.post(
    "/signup",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(auth_rate_limit("signup", limit=5))],
)
def signup(
    signup_data: SignupRequest,
    request: Request,
    response: Response,
    database: Session = Depends(get_db),
):
    require_csrf(request)
    normalized_email = str(signup_data.email).strip().lower()
    if database.query(User).filter(func.lower(User.email) == normalized_email).first() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")

    user = User(
        name=signup_data.name,
        email=normalized_email,
        password_hash=hash_password(signup_data.password.get_secret_value()),
    )
    database.add(user)
    try:
        database.commit()
    except IntegrityError:
        database.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")

    database.refresh(user)
    response.headers["Cache-Control"] = "no-store"
    return user


@router.post(
    "/login",
    response_model=AuthSessionResponse,
    dependencies=[Depends(auth_rate_limit("login", limit=10))],
)
def login(
    credentials: LoginRequest,
    background: BackgroundTasks,
    request: Request,
    response: Response,
    database: Session = Depends(get_db),
):
    require_csrf(request)
    normalized_email = str(credentials.email).strip().lower()
    user = database.query(User).filter(func.lower(User.email) == normalized_email).first()
    if user is None or not verify_password(
        credentials.password.get_secret_value(),
        user.password_hash,
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if user.two_step:
        if not credentials.code:
            issue(database, user, "login", background)
            return JSONResponse({"detail": "Enter the code sent to your email."}, status_code=428)
        consume(database, user, "login", credentials.code)
    return _create_session(user, response, database)


@router.get("/me", response_model=AuthSessionResponse)
def current_user(
    response: Response,
    active: AuthenticatedSession = Depends(get_active_session),
):
    response.headers["Cache-Control"] = "no-store"
    return _session_response(active.user, active.record.expires_at)


@router.post("/refresh", response_model=RefreshResponse)
def refresh_session(
    response: Response,
    active: AuthenticatedSession = Depends(get_active_session),
    database: Session = Depends(get_db),
):
    new_token = secrets.token_urlsafe(48)
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=SESSION_TTL_SECONDS)
    active.record.token_hash = _token_digest(new_token)
    active.record.expires_at = expires_at
    database.commit()

    csrf_token = secrets.token_urlsafe(32)
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        max_age=SESSION_TTL_SECONDS,
        httponly=False,
        secure=SESSION_COOKIE_SECURE,
        samesite="strict",
        path="/",
    )
    _set_session_cookie(response, new_token)
    response.headers["Cache-Control"] = "no-store"
    return RefreshResponse(
        user=UserResponse.model_validate(active.user),
        expires_at=expires_at,
        csrf_token=csrf_token,
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, response: Response, database: Session = Depends(get_db)):
    require_csrf(request)
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if token:
        session = database.query(AuthSession).filter(AuthSession.token_hash == _token_digest(token)).first()
        if session is not None:
            database.delete(session)
            database.commit()

    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=SESSION_COOKIE_SECURE,
        samesite="lax",
    )
    response.delete_cookie(
        key=CSRF_COOKIE_NAME,
        path="/",
        httponly=False,
        secure=SESSION_COOKIE_SECURE,
        samesite="strict",
    )
    response.headers["Cache-Control"] = "no-store"
