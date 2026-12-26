from sqlalchemy import Column, DateTime, ForeignKey, Integer, String

from ..database import Base


class AccountCode(Base):
    __tablename__ = "account_codes"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    purpose = Column(String(12), primary_key=True)
    digest = Column(String(64), nullable=False)
    expires = Column(DateTime, nullable=False)
