from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import bcrypt
from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text, create_engine, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker

from app.config import settings


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True, nullable=False)
    password_hash: Mapped[str | None] = mapped_column(String(255))
    google_id: Mapped[str | None] = mapped_column(String(255), unique=True)
    auth_provider: Mapped[str] = mapped_column(String(32), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    plan_name: Mapped[str] = mapped_column(String(32), default="FREE", nullable=False)
    analysis_credits_total: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    analysis_credits_used: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    last_login: Mapped[datetime | None] = mapped_column(DateTime)


class AuthSession(Base):
    __tablename__ = "auth_sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime)


class Dataset(Base):
    __tablename__ = "datasets"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(500), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    files: Mapped[list["DatasetFile"]] = relationship(cascade="all, delete-orphan")

    __table_args__ = (Index("idx_datasets_user", "user_id"),)


class DatasetFile(Base):
    __tablename__ = "dataset_files"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    dataset_id: Mapped[str] = mapped_column(String(36), ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False)
    file_path: Mapped[str] = mapped_column(Text, nullable=False)
    original_name: Mapped[str] = mapped_column(String(500), nullable=False)


class UpgradeRequest(Base):
    __tablename__ = "upgrade_requests"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    requested_plan: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="PENDING", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime)
    reviewed_by: Mapped[str | None] = mapped_column(String(160))

    __table_args__ = (Index("idx_upgrade_requests_user", "user_id"),)


def _engine():
    if not settings.database_url.startswith("sqlite:///"):
        raise RuntimeError("Only SQLite is supported for local authentication storage.")
    path = Path(settings.database_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    return create_engine(
        settings.database_url,
        connect_args={"check_same_thread": False},
        future=True,
    )


engine = _engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def init_auth_database() -> None:
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        existing = {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(users)")}
        migrations = {
            "plan_name": "ALTER TABLE users ADD COLUMN plan_name VARCHAR(32) NOT NULL DEFAULT 'FREE'",
            "analysis_credits_total": "ALTER TABLE users ADD COLUMN analysis_credits_total INTEGER NOT NULL DEFAULT 5",
            "analysis_credits_used": "ALTER TABLE users ADD COLUMN analysis_credits_used INTEGER NOT NULL DEFAULT 0",
        }
        for column, statement in migrations.items():
            if column not in existing:
                connection.exec_driver_sql(statement)


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _user_dict(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "auth_provider": user.auth_provider,
        "email_verified": user.email_verified,
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "plan_name": user.plan_name,
        "analysis_credits_total": user.analysis_credits_total,
        "analysis_credits_used": user.analysis_credits_used,
        "analysis_credits_remaining": max(user.analysis_credits_total - user.analysis_credits_used, 0),
    }


def create_user(full_name: str, email: str, password: str) -> dict[str, Any]:
    now = datetime.utcnow()
    user = User(
        id=secrets.token_hex(16),
        full_name=full_name,
        email=email.lower(),
        password_hash=bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode(),
        auth_provider="password",
        email_verified=False,
        plan_name="FREE",
        analysis_credits_total=5,
        analysis_credits_used=0,
        created_at=now,
        updated_at=now,
    )
    with SessionLocal() as session:
        try:
            session.add(user)
            session.commit()
        except IntegrityError as exc:
            session.rollback()
            raise ValueError("An account already exists for this email.") from exc
    return _user_dict(user)


def authenticate_user(email: str, password: str) -> dict[str, Any]:
    with SessionLocal() as session:
        user = session.scalar(select(User).where(User.email == email.lower(), User.is_active.is_(True)))
        if not user or not user.password_hash or not bcrypt.checkpw(password.encode(), user.password_hash.encode()):
            raise ValueError("Invalid email or password.")
        user.last_login = datetime.utcnow()
        user.updated_at = datetime.utcnow()
        session.commit()
        return _user_dict(user)


def find_or_create_google_user(google_id: str, email: str, full_name: str, email_verified: bool) -> dict[str, Any]:
    now = datetime.utcnow()
    with SessionLocal() as session:
        user = session.scalar(select(User).where((User.google_id == google_id) | (User.email == email.lower())))
        if user:
            if user.google_id and user.google_id != google_id:
                raise ValueError("This email is already linked to another sign-in method.")
            user.google_id = google_id
            user.auth_provider = "google"
            user.email_verified = email_verified
            user.last_login = now
            user.updated_at = now
            session.commit()
            return _user_dict(user)
        user = User(
            id=secrets.token_hex(16),
            full_name=full_name or email.split("@")[0],
            email=email.lower(),
            google_id=google_id,
            auth_provider="google",
            email_verified=email_verified,
            plan_name="FREE",
            analysis_credits_total=5,
            analysis_credits_used=0,
            created_at=now,
            updated_at=now,
            last_login=now,
        )
        try:
            session.add(user)
            session.commit()
        except IntegrityError as exc:
            session.rollback()
            raise ValueError("This email is already linked to another sign-in method.") from exc
        return _user_dict(user)


def create_session(user_id: str) -> str:
    token = secrets.token_urlsafe(48)
    now = datetime.utcnow()
    with SessionLocal() as session:
        session.add(AuthSession(
            token_hash=_hash(token),
            user_id=user_id,
            created_at=now,
            expires_at=now + timedelta(seconds=settings.session_ttl_seconds),
        ))
        session.commit()
    return token


def get_user_by_session(token: str) -> dict[str, Any] | None:
    with SessionLocal() as session:
        row = session.execute(
            select(User, AuthSession)
            .join(AuthSession, AuthSession.user_id == User.id)
            .where(AuthSession.token_hash == _hash(token), AuthSession.expires_at > datetime.utcnow(), User.is_active.is_(True))
        ).first()
        return _user_dict(row[0]) if row else None


def delete_session(token: str | None) -> None:
    if not token:
        return
    with SessionLocal() as session:
        row = session.get(AuthSession, _hash(token))
        if row:
            session.delete(row)
            session.commit()


def create_reset_token(email: str) -> tuple[str, str] | None:
    with SessionLocal() as session:
        user = session.scalar(select(User).where(User.email == email.lower(), User.is_active.is_(True)))
        if not user:
            return None
        token = secrets.token_urlsafe(40)
        session.add(PasswordResetToken(
            token_hash=_hash(token),
            user_id=user.id,
            expires_at=datetime.utcnow() + timedelta(seconds=settings.password_reset_ttl_seconds),
        ))
        session.commit()
        return token, user.email


def reset_password(token: str, password: str) -> None:
    with SessionLocal() as session:
        reset = session.scalar(
            select(PasswordResetToken).where(
                PasswordResetToken.token_hash == _hash(token),
                PasswordResetToken.expires_at > datetime.utcnow(),
                PasswordResetToken.used_at.is_(None),
            )
        )
        if not reset:
            raise ValueError("The password reset link is invalid or expired.")
        user = session.get(User, reset.user_id)
        user.password_hash = bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()
        user.auth_provider = "password"
        user.updated_at = datetime.utcnow()
        reset.used_at = datetime.utcnow()
        session.commit()


def save_dataset(dataset_id: str, user_id: str, name: str, files: list[tuple[str, str]]) -> None:
    with SessionLocal() as session:
        dataset = Dataset(id=dataset_id, user_id=user_id, name=name, created_at=datetime.utcnow())
        dataset.files = [DatasetFile(file_path=path, original_name=original_name) for path, original_name in files]
        session.add(dataset)
        session.commit()


def get_dataset_files(dataset_id: str, user_id: str) -> list[dict[str, Any]]:
    with SessionLocal() as session:
        rows = session.execute(
            select(DatasetFile.file_path, DatasetFile.original_name)
            .join(Dataset, Dataset.id == DatasetFile.dataset_id)
            .where(DatasetFile.dataset_id == dataset_id, Dataset.user_id == user_id)
            .order_by(DatasetFile.id)
        ).all()
        return [{"file_path": row.file_path, "original_name": row.original_name} for row in rows]


def get_dataset_info(dataset_id: str, user_id: str) -> dict[str, Any] | None:
    with SessionLocal() as session:
        dataset = session.scalar(
            select(Dataset).where(Dataset.id == dataset_id, Dataset.user_id == user_id)
        )
        if not dataset:
            return None
        return {
            "dataset_id": dataset.id,
            "name": dataset.name,
            "created_at": dataset.created_at.isoformat(),
            "files": [file.original_name for file in dataset.files],
        }


def list_user_datasets(user_id: str) -> list[dict[str, Any]]:
    with SessionLocal() as session:
        datasets = session.scalars(
            select(Dataset).where(Dataset.user_id == user_id).order_by(Dataset.created_at.desc())
        ).all()
        return [
            {
                "dataset_id": dataset.id,
                "name": dataset.name,
                "created_at": dataset.created_at.isoformat(),
                "files": [file.original_name for file in dataset.files],
            }
            for dataset in datasets
        ]


class CreditLimitError(ValueError):
    pass


PLAN_DEFINITIONS: dict[str, dict[str, Any]] = {
    "FREE": {"label": "Free Tier", "monthly_price": "₹0", "included_analyses": 5},
    "PRO_TERMINAL": {"label": "Pro Terminal", "monthly_price": "₹299", "included_analyses": 100},
    "BUSINESS_VAULT": {"label": "Business Vault", "monthly_price": "₹999", "included_analyses": 500},
}


def consume_analysis_credit(user_id: str) -> dict[str, Any]:
    with SessionLocal() as session:
        result = session.execute(
            update(User)
            .where(User.id == user_id, User.analysis_credits_used < User.analysis_credits_total)
            .values(analysis_credits_used=User.analysis_credits_used + 1, updated_at=datetime.utcnow())
        )
        if result.rowcount != 1:
            user = session.get(User, user_id)
            if not user:
                raise ValueError("Authenticated user was not found.")
            raise CreditLimitError("You have used all analysis credits available on your current plan.")
        session.commit()
        user = session.get(User, user_id)
        return _user_dict(user)


def refund_analysis_credit(user_id: str) -> None:
    with SessionLocal() as session:
        session.execute(
            update(User)
            .where(User.id == user_id, User.analysis_credits_used > 0)
            .values(analysis_credits_used=User.analysis_credits_used - 1, updated_at=datetime.utcnow())
        )
        session.commit()


def get_account_summary(user_id: str) -> dict[str, Any]:
    with SessionLocal() as session:
        user = session.get(User, user_id)
        if not user:
            raise ValueError("Authenticated user was not found.")
        dataset_count = session.scalar(select(Dataset).where(Dataset.user_id == user_id).count()) if False else len(
            session.scalars(select(Dataset).where(Dataset.user_id == user_id)).all()
        )
        requests = session.scalars(
            select(UpgradeRequest)
            .where(UpgradeRequest.user_id == user_id)
            .order_by(UpgradeRequest.created_at.desc())
        ).all()
        result = _user_dict(user)
        result.update({
            "dataset_count": dataset_count,
            "upgrade_requests": [
                {
                    "id": item.id,
                    "requested_plan": item.requested_plan,
                    "status": item.status,
                    "created_at": item.created_at.isoformat(),
                    "reviewed_at": item.reviewed_at.isoformat() if item.reviewed_at else None,
                }
                for item in requests
            ],
        })
        return result


def create_upgrade_request(user_id: str, requested_plan: str) -> dict[str, Any]:
    if requested_plan not in PLAN_DEFINITIONS or requested_plan == "FREE":
        raise ValueError("Choose a paid plan for manual activation.")
    now = datetime.utcnow()
    with SessionLocal() as session:
        existing = session.scalar(
            select(UpgradeRequest)
            .where(
                UpgradeRequest.user_id == user_id,
                UpgradeRequest.requested_plan == requested_plan,
                UpgradeRequest.status == "PENDING",
            )
            .order_by(UpgradeRequest.created_at.desc())
        )
        if existing:
            return {"id": existing.id, "requested_plan": existing.requested_plan, "status": existing.status, "created_at": existing.created_at.isoformat()}
        request = UpgradeRequest(id=secrets.token_hex(16), user_id=user_id, requested_plan=requested_plan, status="PENDING", created_at=now)
        session.add(request)
        session.commit()
        return {"id": request.id, "requested_plan": request.requested_plan, "status": request.status, "created_at": request.created_at.isoformat()}


def list_upgrade_requests(user_id: str) -> list[dict[str, Any]]:
    return get_account_summary(user_id)["upgrade_requests"]


def review_upgrade_request(request_id: str, decision: str, reviewer: str) -> dict[str, Any]:
    if decision not in {"activate", "reject"}:
        raise ValueError("Decision must be activate or reject.")
    with SessionLocal() as session:
        request = session.get(UpgradeRequest, request_id)
        if not request:
            raise KeyError("Upgrade request not found.")
        if request.status != "PENDING":
            raise ValueError(f"Upgrade request is already {request.status}.")
        request.status = "ACTIVE" if decision == "activate" else "REJECTED"
        request.reviewed_at = datetime.utcnow()
        request.reviewed_by = reviewer
        if decision == "activate":
            user = session.get(User, request.user_id)
            plan = PLAN_DEFINITIONS[request.requested_plan]
            user.plan_name = request.requested_plan
            user.analysis_credits_total = max(user.analysis_credits_total, user.analysis_credits_used + plan["included_analyses"])
            user.updated_at = datetime.utcnow()
        session.commit()
        return {
            "id": request.id,
            "user_id": request.user_id,
            "requested_plan": request.requested_plan,
            "status": request.status,
            "created_at": request.created_at.isoformat(),
            "reviewed_at": request.reviewed_at.isoformat(),
        }


def list_all_upgrade_requests(status: str | None = None) -> list[dict[str, Any]]:
    with SessionLocal() as session:
        query = select(UpgradeRequest, User).join(User, User.id == UpgradeRequest.user_id).order_by(UpgradeRequest.created_at.desc())
        if status:
            query = query.where(UpgradeRequest.status == status)
        return [
            {
                "id": request.id,
                "user_id": request.user_id,
                "email": user.email,
                "full_name": user.full_name,
                "requested_plan": request.requested_plan,
                "status": request.status,
                "created_at": request.created_at.isoformat(),
                "reviewed_at": request.reviewed_at.isoformat() if request.reviewed_at else None,
            }
            for request, user in session.execute(query).all()
        ]
