from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint

from ..database import Base


class ProjectActivity(Base):
    __tablename__ = "project_activities"
    __table_args__ = (
        UniqueConstraint("project_id", "dedupe_key", name="uq_project_activities_project_dedupe"),
        Index("ix_project_activities_project_id_id", "project_id", "id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    actor_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_name = Column(String(150), nullable=False)
    event_type = Column(String(60), nullable=False)
    description = Column(Text, nullable=False)
    related_type = Column(String(30), nullable=True)
    related_id = Column(Integer, nullable=True)
    dedupe_key = Column(String(255), nullable=False)
    created_at = Column(
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
    )
