import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError
from app.modules.identity_auth.models import User, UserSession
from app.modules.identity_auth.security import (
    DUMMY_PASSWORD_HASH,
    derive_csrf_token,
    generate_opaque_token,
    hash_token,
    verify_password_async,
)


@dataclass(frozen=True, slots=True)
class LoginResult:
    user_id: uuid.UUID
    session_token: str
    csrf_token: str
    expires_at: datetime


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


async def authenticate_user(
    session: AsyncSession,
    *,
    settings: Settings,
    email: str,
    password: str,
    client_ip: str,
    user_agent: str | None,
    now: datetime | None = None,
) -> LoginResult:
    normalized_email = email.strip().lower()
    stmt = select(User).where(User.email == normalized_email)
    user = (await session.execute(stmt)).scalar_one_or_none()

    target_hash = user.password_hash if user is not None else DUMMY_PASSWORD_HASH
    password_ok = await verify_password_async(password, target_hash)

    if user is None or not user.is_active or not password_ok:
        raise AppError(
            code="AUTH_INVALID_CREDENTIALS",
            message="Invalid email or password.",
            status_code=401,
        )

    current_time = _as_utc(now or datetime.now(UTC))
    raw_session_token = generate_opaque_token(32)
    raw_csrf_token = derive_csrf_token(raw_session_token)

    db_session = UserSession(
        user_id=user.id,
        token_hash=hash_token(raw_session_token),
        csrf_token_hash=hash_token(raw_csrf_token),
        user_agent=(user_agent or "")[:255] or None,
        ip_address=(client_ip or "")[:64] or None,
        expires_at=current_time + timedelta(seconds=settings.session_idle_ttl_seconds),
        max_expires_at=current_time + timedelta(seconds=settings.session_max_ttl_seconds),
        created_at=current_time,
        last_seen_at=current_time,
    )
    session.add(db_session)
    await session.flush()

    return LoginResult(
        user_id=user.id,
        session_token=raw_session_token,
        csrf_token=raw_csrf_token,
        expires_at=db_session.expires_at,
    )


async def resolve_session_user(
    session: AsyncSession,
    *,
    settings: Settings,
    raw_token: str | None,
    now: datetime | None = None,
) -> tuple[User, UserSession]:
    if not raw_token:
        raise AppError(
            code="AUTH_SESSION_INVALID",
            message="Authentication required.",
            status_code=401,
        )

    token_digest = hash_token(raw_token)
    stmt = select(UserSession).where(UserSession.token_hash == token_digest)
    db_session = (await session.execute(stmt)).scalar_one_or_none()

    if db_session is None or db_session.revoked_at is not None:
        raise AppError(
            code="AUTH_SESSION_INVALID",
            message="Session is invalid or has been revoked.",
            status_code=401,
        )

    current_time = _as_utc(now or datetime.now(UTC))
    idle_exp = _as_utc(db_session.expires_at)
    max_exp = _as_utc(db_session.max_expires_at)

    if current_time >= idle_exp or current_time >= max_exp:
        raise AppError(
            code="AUTH_SESSION_EXPIRED",
            message="Session has expired.",
            status_code=401,
        )

    user_stmt = select(User).where(User.id == db_session.user_id)
    user = (await session.execute(user_stmt)).scalar_one_or_none()
    if user is None or not user.is_active:
        raise AppError(
            code="AUTH_SESSION_INVALID",
            message="User account is inactive.",
            status_code=401,
        )

    next_idle_exp = min(
        current_time + timedelta(seconds=settings.session_idle_ttl_seconds),
        max_exp,
    )
    db_session.last_seen_at = current_time
    db_session.expires_at = next_idle_exp
    await session.flush()
    return user, db_session


async def logout_session(
    session: AsyncSession,
    *,
    raw_token: str | None,
    now: datetime | None = None,
) -> None:
    if not raw_token:
        return
    token_digest = hash_token(raw_token)
    current_time = _as_utc(now or datetime.now(UTC))
    await session.execute(
        update(UserSession)
        .where(UserSession.token_hash == token_digest, UserSession.revoked_at.is_(None))
        .values(revoked_at=current_time)
    )
    await session.flush()


async def list_active_users_by_roles(
    session: AsyncSession,
    *,
    roles: list[str],
) -> list[User]:
    """Read-only provider contract used by downstream modules (e.g., approval-workflow)."""
    if not roles:
        return []
    requested = set(roles)
    stmt = select(User).where(User.is_active.is_(True))
    users = list((await session.execute(stmt)).scalars().all())
    return [u for u in users if requested.intersection(u.roles or [])]
