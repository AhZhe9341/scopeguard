import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.database import Base
from app.modules.capability_catalog.models import CapabilityItem
from app.modules.identity_auth.models import User
from app.modules.identity_auth.security import verify_password_async
from app.seed import DEFAULT_CAPABILITIES, seed_baseline_data


async def test_seed_baseline_data_is_idempotent_and_hashes_password() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    async with factory() as session:
        first = await seed_baseline_data(
            session,
            admin_email="Admin@ScopeGuard.local ",
            admin_password="InitialAdmin#2026",
            admin_full_name="ScopeGuard Admin",
        )
        await session.commit()

        assert first.admin_created is True
        assert first.capabilities_created == len(DEFAULT_CAPABILITIES)
        assert first.capabilities_skipped == 0

        user = (
            await session.execute(select(User).where(User.email == "admin@scopeguard.local"))
        ).scalar_one()
        assert "ADMIN" in user.roles
        assert await verify_password_async("InitialAdmin#2026", user.password_hash)

    # Second run must be completely idempotent
    async with factory() as session:
        second = await seed_baseline_data(
            session,
            admin_email="admin@scopeguard.local",
            admin_password="InitialAdmin#2026",
            admin_full_name="ScopeGuard Admin",
        )
        await session.commit()

        assert second.admin_created is False
        assert second.capabilities_created == 0
        assert second.capabilities_skipped == len(DEFAULT_CAPABILITIES)

        user_count = (await session.execute(select(func.count()).select_from(User))).scalar_one()
        cap_count = (
            await session.execute(select(func.count()).select_from(CapabilityItem))
        ).scalar_one()
        assert user_count == 1
        assert cap_count == len(DEFAULT_CAPABILITIES)


async def test_seed_baseline_data_rejects_short_password() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    async with factory() as session:
        with pytest.raises(ValueError, match="at least 12 characters"):
            await seed_baseline_data(
                session,
                admin_email="admin@scopeguard.local",
                admin_password="short",
                admin_full_name="Admin",
            )
