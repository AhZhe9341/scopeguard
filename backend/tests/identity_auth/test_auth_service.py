import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import app.core.models
import app.modules.identity_auth.models  # noqa: F401
from app.core.config import Settings
from app.core.database import Base
from app.core.errors import AppError
from app.modules.identity_auth.models import User
from app.modules.identity_auth.security import hash_password_async
from app.modules.identity_auth.service import (
    authenticate_user,
    list_active_users_by_roles,
    logout_session,
    resolve_session_user,
)


async def _make_sqlite_session_factory() -> async_sessionmaker[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    return async_sessionmaker(bind=engine, expire_on_commit=False)


async def test_login_resolve_and_logout_lifecycle() -> None:
    factory = await _make_sqlite_session_factory()
    settings = Settings(database_url="sqlite+aiosqlite:///:memory:")

    async with factory() as session:
        user = User(
            email="sales.lead@example.com",
            full_name="Sales Lead",
            password_hash=await hash_password_async("PassWord#123"),
            roles=["SALES_LEAD"],
            preferred_locale="en",
            is_active=True,
        )
        session.add(user)
        await session.commit()

        login_res = await authenticate_user(
            session,
            settings=settings,
            email="SALES.LEAD@example.com",
            password="PassWord#123",
            client_ip="127.0.0.1",
            user_agent="pytest-agent",
        )
        assert login_res.user_id == user.id
        assert login_res.csrf_token

        resolved_user, _sess = await resolve_session_user(
            session,
            settings=settings,
            raw_token=login_res.session_token,
            now=datetime.now(UTC),
        )
        assert resolved_user.id == user.id

        await logout_session(session, raw_token=login_res.session_token)
        await session.commit()

        with pytest_raises_app_error("AUTH_SESSION_INVALID", 401):
            await resolve_session_user(
                session,
                settings=settings,
                raw_token=login_res.session_token,
                now=datetime.now(UTC),
            )


def pytest_raises_app_error(expected_code: str, expected_status: int):  # type: ignore[no-untyped-def]
    import pytest

    class _Ctx:
        def __enter__(self) -> None:
            self._exc_ctx = pytest.raises(AppError)
            self._exc_info = self._exc_ctx.__enter__()

        def __exit__(self, exc_type, exc_val, exc_tb) -> bool:  # type: ignore[no-untyped-def]
            handled = self._exc_ctx.__exit__(exc_type, exc_val, exc_tb)
            err = self._exc_info.value
            assert err.code == expected_code
            assert err.status_code == expected_status
            return handled

    return _Ctx()


async def test_inactive_user_and_expired_session_rejected() -> None:
    factory = await _make_sqlite_session_factory()
    settings = Settings(database_url="sqlite+aiosqlite:///:memory:")

    async with factory() as session:
        user = User(
            email="disabled@example.com",
            full_name="Disabled User",
            password_hash=await hash_password_async("PassWord#123"),
            roles=["PRESALES"],
            is_active=False,
        )
        session.add(user)
        await session.commit()

        with pytest_raises_app_error("AUTH_INVALID_CREDENTIALS", 401):
            await authenticate_user(
                session,
                settings=settings,
                email="disabled@example.com",
                password="PassWord#123",
                client_ip="127.0.0.1",
                user_agent=None,
            )

        user.is_active = True
        await session.commit()
        login_res = await authenticate_user(
            session,
            settings=settings,
            email="disabled@example.com",
            password="PassWord#123",
            client_ip="127.0.0.1",
            user_agent=None,
        )
        future_now = datetime.now(UTC) + timedelta(days=8)
        with pytest_raises_app_error("AUTH_SESSION_EXPIRED", 401):
            await resolve_session_user(
                session,
                settings=settings,
                raw_token=login_res.session_token,
                now=future_now,
            )


async def test_list_active_users_by_roles_filters_active_and_dedups() -> None:
    factory = await _make_sqlite_session_factory()

    async with factory() as session:
        u1 = User(
            id=uuid.uuid4(),
            email="lead1@example.com",
            full_name="Lead 1",
            password_hash="x",
            roles=["DELIVERY_LEAD", "SALES_LEAD"],
            is_active=True,
        )
        u2 = User(
            id=uuid.uuid4(),
            email="lead2@example.com",
            full_name="Lead 2",
            password_hash="x",
            roles=["DELIVERY_LEAD"],
            is_active=False,
        )
        session.add_all([u1, u2])
        await session.commit()

        approvers = await list_active_users_by_roles(session, roles=["DELIVERY_LEAD", "SALES_LEAD"])
        assert [u.id for u in approvers] == [u1.id]
