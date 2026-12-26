import hashlib
import os
import secrets
import smtplib
import ssl
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response
from pydantic import BaseModel, EmailStr, Field, SecretStr, field_validator
from sqlalchemy.orm import Session

from ..core.security import hash_password, verify_password
from ..database import get_db
from ..dependencies.auth import AuthenticatedSession, get_active_session, require_csrf
from ..dependencies.rate_limit import auth_rate_limit
from ..models.account_code import AccountCode
from ..models.auth_session import AuthSession
from ..models.user import User
from ..schemas.timestamps import serialize_utc

router = APIRouter(prefix="/api/account", tags=["account"])
limited = [Depends(auth_rate_limit("account", limit=10))]
public = [Depends(require_csrf), *limited]


class Address(BaseModel):
    email: EmailStr


class Code(BaseModel):
    code: str = Field(min_length=8, max_length=32)


class NewPassword(BaseModel):
    password: SecretStr = Field(min_length=12, max_length=128)

    @field_validator("password")
    @classmethod
    def nonempty(cls, value):
        if not value.get_secret_value().strip():
            raise ValueError("Password cannot be blank")
        return value


class Reset(Address, Code, NewPassword):
    pass


class Change(NewPassword):
    current: SecretStr = Field(max_length=128)


class TwoStep(BaseModel):
    current: SecretStr = Field(max_length=128)
    enabled: bool


def mail_ready():
    return bool(os.getenv("SMTP_HOST") and os.getenv("SMTP_FROM"))


def deliver(address, purpose, code):
    message = EmailMessage()
    message["From"] = os.environ["SMTP_FROM"]
    message["To"] = address
    message["Subject"] = f"CollabSpace {purpose} code"
    message.set_content(f"Your {purpose} code is {code}. It expires in 10 minutes. Do not share it.")
    with smtplib.SMTP_SSL(os.environ["SMTP_HOST"], int(os.getenv("SMTP_PORT", "465")),
                          context=ssl.create_default_context(), timeout=10) as smtp:
        if os.getenv("SMTP_USER"):
            smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
        smtp.send_message(message)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def issue(db, user, purpose, background):
    if not mail_ready():
        raise HTTPException(503, "Email delivery is not configured")
    code = secrets.token_hex(8)
    db.merge(AccountCode(user_id=user.id, purpose=purpose, digest=digest(code),
                         expires=datetime.utcnow() + timedelta(minutes=10)))
    db.commit()
    background.add_task(deliver, user.email, purpose, code)


def consume(db, user, purpose, code):
    removed = db.query(AccountCode).filter(
        AccountCode.user_id == user.id, AccountCode.purpose == purpose,
        AccountCode.digest == digest(code.strip()), AccountCode.expires > datetime.utcnow(),
    ).delete(synchronize_session=False)
    if not removed:
        raise HTTPException(400, "Invalid or expired code")


def require_password(user, password):
    if not verify_password(password.get_secret_value(), user.password_hash):
        raise HTTPException(400, "Current password is incorrect")


@router.get("")
def security(response: Response, active: AuthenticatedSession = Depends(get_active_session),
             db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    sessions = db.query(AuthSession).filter(AuthSession.user_id == active.user.id,
                                             AuthSession.expires_at > datetime.now(timezone.utc))
    return {"verified": active.user.email_verified, "two_step": active.user.two_step,
            "mail": mail_ready(), "sessions": [
                {"current": row.id == active.record.id, "created": serialize_utc(row.created_at),
                 "expires": serialize_utc(row.expires_at)} for row in sessions.order_by(AuthSession.id.desc())
            ]}


def revoke_others(db, active):
    db.query(AuthSession).filter(AuthSession.user_id == active.user.id,
                                 AuthSession.id != active.record.id).delete(synchronize_session=False)


@router.post("/revoke", status_code=204)
def revoke(active: AuthenticatedSession = Depends(get_active_session), db: Session = Depends(get_db)):
    revoke_others(db, active)
    db.commit()


@router.post("/password", dependencies=limited, status_code=204)
def change(data: Change, active: AuthenticatedSession = Depends(get_active_session), db: Session = Depends(get_db)):
    require_password(active.user, data.current)
    active.user.password_hash = hash_password(data.password.get_secret_value())
    revoke_others(db, active)
    db.query(AccountCode).filter_by(user_id=active.user.id).delete()
    db.commit()


@router.post("/verification", dependencies=limited, status_code=204)
def verification(background: BackgroundTasks, active: AuthenticatedSession = Depends(get_active_session),
                 db: Session = Depends(get_db)):
    issue(db, active.user, "verification", background)


@router.post("/verify", dependencies=limited, status_code=204)
def verify(data: Code, active: AuthenticatedSession = Depends(get_active_session), db: Session = Depends(get_db)):
    consume(db, active.user, "verification", data.code)
    active.user.email_verified = True
    db.commit()


@router.post("/two-step", dependencies=limited, status_code=204)
def toggle(data: TwoStep, active: AuthenticatedSession = Depends(get_active_session), db: Session = Depends(get_db)):
    require_password(active.user, data.current)
    if data.enabled and not (mail_ready() and active.user.email_verified):
        raise HTTPException(400, "Verify your email before enabling two-step sign-in")
    active.user.two_step = data.enabled
    revoke_others(db, active)
    db.query(AccountCode).filter_by(user_id=active.user.id).delete()
    db.commit()


@router.post("/forgot", dependencies=public, status_code=204)
def forgot(data: Address, background: BackgroundTasks, db: Session = Depends(get_db)):
    if not mail_ready():
        raise HTTPException(503, "Email delivery is not configured")
    user = db.query(User).filter_by(email=str(data.email).lower()).first()
    if user:
        issue(db, user, "reset", background)


@router.post("/reset", dependencies=public, status_code=204)
def reset(data: Reset, db: Session = Depends(get_db)):
    user = db.query(User).filter_by(email=str(data.email).lower()).first()
    if not user:
        raise HTTPException(400, "Invalid or expired code")
    consume(db, user, "reset", data.code)
    user.password_hash = hash_password(data.password.get_secret_value())
    db.query(AccountCode).filter_by(user_id=user.id).delete()
    db.query(AuthSession).filter_by(user_id=user.id).delete()
    db.commit()
