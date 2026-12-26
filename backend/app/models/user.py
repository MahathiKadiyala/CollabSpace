from sqlalchemy import Boolean, Column, DateTime, Index, Integer, String, text
from sqlalchemy.orm import relationship
from datetime import datetime, timezone

from ..database import Base


class User(Base):
    __tablename__ = "users"
    __table_args__ = (Index("uq_users_email_lower", text("lower(email)"), unique=True),)

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    email_verified = Column(Boolean, server_default="false", default=False, nullable=False)
    two_step = Column(Boolean, server_default="false", default=False, nullable=False)
    password_hash = Column(String(255), nullable=False)
    created_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
        nullable=False,
    )

    owned_projects = relationship("Project", back_populates="owner")
    project_memberships = relationship("ProjectMember", back_populates="user")
    tasks = relationship("Task", back_populates="assignee")
    messages = relationship("Message", back_populates="user")
    notes = relationship("Note", back_populates="user")
    files = relationship("File", back_populates="user")
    announcements = relationship("Announcement", back_populates="user")
    sessions = relationship("AuthSession", back_populates="user", cascade="all, delete-orphan")
