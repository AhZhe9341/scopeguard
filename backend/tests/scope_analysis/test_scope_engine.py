import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import app.core.models
import app.modules.capability_catalog.models
import app.modules.document_ingestion.models
import app.modules.identity_auth.models  # noqa: F401
from app.core.database import Base
from app.modules.capability_catalog.models import CapabilityItem
from app.modules.scope_analysis.models import ScopeAssessment
from app.modules.scope_analysis.service import (
    evaluate_scope_requirements,
    get_latest_assessment,
)


async def _make_session_factory() -> async_sessionmaker[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    return async_sessionmaker(bind=engine, expire_on_commit=False)


def test_evaluate_scope_requirements_matches_capabilities_and_flags_gaps() -> None:
    cap_sso = CapabilityItem(
        code="CAP-SSO",
        name="Enterprise SSO",
        category="SECURITY",
        base_effort_days=Decimal("5.00"),
        unit_daily_rate=Decimal("1000.00"),
        tags=["sso", "saml"],
        is_active=True,
    )
    cap_audit = CapabilityItem(
        code="CAP-AUDIT",
        name="Audit Logging",
        category="SECURITY",
        base_effort_days=Decimal("3.00"),
        unit_daily_rate=Decimal("1000.00"),
        tags=["audit", "compliance"],
        is_active=True,
    )

    result = evaluate_scope_requirements(
        requirements=[
            "Need SAML SSO login",
            "Immutable audit trail for compliance",
            "Custom legacy mainframe migration",
        ],
        capabilities=[cap_sso, cap_audit],
    )

    assert result.total_effort_days == Decimal("8.00")
    assert result.estimated_base_cost == Decimal("8000.00")
    assert [m["code"] for m in result.matched_capabilities] == ["CAP-SSO", "CAP-AUDIT"]
    assert any(f["code"] == "UNMAPPED_REQUIREMENT" for f in result.guardrail_flags)
    assert result.risk_level in {"MEDIUM", "HIGH"}


async def test_get_latest_assessment_returns_most_recent_for_opportunity() -> None:
    factory = await _make_session_factory()
    user_id = uuid.uuid4()
    base_time = datetime(2026, 11, 30, 8, 0, tzinfo=UTC)

    async with factory() as session:
        a1 = ScopeAssessment(
            opportunity_code="OPP-100",
            risk_level="LOW",
            total_effort_days=Decimal("4.00"),
            estimated_base_cost=Decimal("4000.00"),
            created_by_user_id=user_id,
            created_at=base_time,
        )
        a2 = ScopeAssessment(
            opportunity_code="OPP-100",
            risk_level="HIGH",
            total_effort_days=Decimal("18.00"),
            estimated_base_cost=Decimal("21600.00"),
            created_by_user_id=user_id,
            created_at=base_time + timedelta(minutes=1),
        )
        session.add_all([a1, a2])
        await session.commit()

        latest = await get_latest_assessment(session, opportunity_code="opp-100")
        assert latest is not None
        assert latest.id == a2.id
        assert latest.risk_level == "HIGH"
