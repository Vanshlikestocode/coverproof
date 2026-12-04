import os
from datetime import UTC, datetime

from sqlalchemy import JSON, ForeignKey, Index, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

HOSTED = bool(os.environ.get("VERCEL")) or os.environ.get("APPEALWISE_ENV") == "production"
if HOSTED and not os.environ.get("DATABASE_URL"):
    raise RuntimeError("DATABASE_URL must be set in production (no SQLite fallback on serverless)")
DATABASE_URL = os.environ.get("DATABASE_URL", "sqlite:///./appealwise.db")
# Hosted Postgres providers hand out postgres:// URLs; SQLAlchemy needs the driver named.
for prefix in ("postgres://", "postgresql://"):
    if DATABASE_URL.startswith(prefix):
        DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL[len(prefix) :]
engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
    pool_pre_ping=True,
)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


def now() -> datetime:
    return datetime.now(UTC)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(100))
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(default=now)


class Case(Base):
    """One denied claim and its appeal draft. Free text is redacted of direct identifiers before it is stored."""

    __tablename__ = "cases"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(200))
    payer: Mapped[str] = mapped_column(String(80), default="Medicare")
    state: Mapped[str | None] = mapped_column(String(4))
    service: Mapped[str] = mapped_column(String(300))
    service_code: Mapped[str | None] = mapped_column(String(12))
    diagnosis: Mapped[str] = mapped_column(String(300))
    diagnosis_code: Mapped[str | None] = mapped_column(String(12))
    denial_code: Mapped[str | None] = mapped_column(String(12))
    denial_reason: Mapped[str] = mapped_column(Text)
    facts: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(16), default="draft")  # draft|ready|submitted|won|lost
    result: Mapped[dict | None] = mapped_column(JSON)  # agent output: letter, sentences, sources, trace, stats
    letter: Mapped[str | None] = mapped_column(Text)  # the user's edited letter, if any
    created_at: Mapped[datetime] = mapped_column(default=now)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)
    __table_args__ = (Index("ix_cases_owner_created", "owner_id", "created_at"),)


class Attempt(Base):
    """One row per throttled action (login, signup, email check, draft). Shared across serverless instances."""

    __tablename__ = "attempts"
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(400))
    at: Mapped[datetime] = mapped_column(default=now)
    __table_args__ = (Index("ix_attempts_key_at", "key", "at"),)
