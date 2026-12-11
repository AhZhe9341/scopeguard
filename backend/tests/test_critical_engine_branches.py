import uuid
from decimal import Decimal

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.database import Base
from app.core.errors import AppError
from app.modules.approval_workflow.service import decide_approval_request
from app.modules.capability_catalog.models import CapabilityItem
from app.modules.quoting_workbench.service import calculate_quote_summary
from app.modules.scope_analysis.service import (
    evaluate_scope_requirements,
    get_latest_assessment,
)


async def test_scope_analysis_all_risk_levels_dedup_and_blank_guards() -> None:
    small_cap = CapabilityItem(
        id=uuid.uuid4(),
        code="CAP-SSO",
        name="Single Sign On",
        category="SECURITY",
        base_effort_days=Decimal("3.00"),
        unit_daily_rate=Decimal("1000.00"),
        tags=["sso", "oidc"],
        is_active=True,
    )
    large_cap = CapabilityItem(
        id=uuid.uuid4(),
        code="CAP-ERP",
        name="ERP Core Migration",
        category="DATA",
        base_effort_days=Decimal("16.00"),
        unit_daily_rate=Decimal("1200.00"),
        tags=["erp", "migration"],
        is_active=True,
    )

    # LOW risk + blank requirement skipped + duplicate capability match deduplicated
    low_result = evaluate_scope_requirements(
        requirements=["   ", "Need SSO login", "Also support OIDC authentication"],
        capabilities=[small_cap, large_cap],
    )
    assert low_result.risk_level == "LOW"
    assert low_result.total_effort_days == Decimal("3.00")
    assert len(low_result.matched_capabilities) == 1
    assert low_result.guardrail_flags == []

    # HIGH risk (>= 15 effort days)
    high_result = evaluate_scope_requirements(
        requirements=["Full ERP migration"],
        capabilities=[small_cap, large_cap],
    )
    assert high_result.risk_level == "HIGH"
    assert high_result.total_effort_days == Decimal("16.00")

    # Blank opportunity code returns None without hitting DB rows
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    async with factory() as session:
        assert await get_latest_assessment(session, opportunity_code="   ") is None


def test_quote_summary_full_discount_zero_quoted_total() -> None:
    summary = calculate_quote_summary(
        base_cost_total=Decimal("5000.00"),
        discount_pct=Decimal("100.00"),
        target_margin_pct=Decimal("20.00"),
    )
    assert summary.quoted_total == Decimal("0.00")
    assert summary.margin_pct == Decimal("-100.00")
    assert summary.requires_approval is True


async def test_decide_approval_rejects_invalid_decision_keyword() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    async with factory() as session:
        with pytest.raises(AppError) as exc_info:
            await decide_approval_request(
                session,
                approval_id=uuid.uuid4(),
                decision="MAYBE",
                decided_by_user_id=uuid.uuid4(),
            )
        assert exc_info.value.code == "APPROVAL_INVALID_DECISION"
        assert exc_info.value.status_code == 400
