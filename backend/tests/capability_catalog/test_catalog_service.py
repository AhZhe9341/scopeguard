import uuid
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import app.core.models
import app.modules.identity_auth.models  # noqa: F401
from app.core.database import Base
from app.modules.capability_catalog.models import CapabilityItem
from app.modules.capability_catalog.service import (
    get_capability_by_code,
    list_active_capabilities,
)


async def _make_session_factory() -> async_sessionmaker[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    return async_sessionmaker(bind=engine, expire_on_commit=False)


async def test_list_active_capabilities_and_lookup_by_code() -> None:
    factory = await _make_session_factory()

    async with factory() as session:
        item1 = CapabilityItem(
            id=uuid.uuid4(),
            code="CAP-SSO-SAML",
            name="Enterprise SSO (SAML 2.0 / OIDC)",
            category="SECURITY_IDENTITY",
            base_effort_days=Decimal("5.00"),
            unit_daily_rate=Decimal("1200.00"),
            min_margin_pct=Decimal("25.00"),
            required_roles=["DELIVERY_LEAD"],
            tags=["sso", "identity"],
            is_active=True,
        )
        item2 = CapabilityItem(
            id=uuid.uuid4(),
            code="CAP-LEGACY-RET",
            name="Retired Connector",
            category="INTEGRATION",
            base_effort_days=Decimal("3.00"),
            unit_daily_rate=Decimal("900.00"),
            is_active=False,
        )
        session.add_all([item1, item2])
        await session.commit()

        active = await list_active_capabilities(session)
        assert [c.code for c in active] == ["CAP-SSO-SAML"]

        by_cat = await list_active_capabilities(session, category="SECURITY_IDENTITY")
        assert len(by_cat) == 1

        found = await get_capability_by_code(session, code="cap-sso-saml")
        assert found is not None
        assert found.id == item1.id
        assert await get_capability_by_code(session, code="CAP-LEGACY-RET") is None
