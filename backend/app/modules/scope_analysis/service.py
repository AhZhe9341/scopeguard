import re
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.capability_catalog.models import CapabilityItem
from app.modules.scope_analysis.models import ScopeAssessment

_HIGH_EFFORT_THRESHOLD = Decimal("15.00")
_MEDIUM_EFFORT_THRESHOLD = Decimal("6.00")


@dataclass(frozen=True, slots=True)
class ScopeEvaluationResult:
    risk_level: str
    total_effort_days: Decimal
    estimated_base_cost: Decimal
    matched_capabilities: list[dict[str, object]]
    guardrail_flags: list[dict[str, object]]


def _tokenize(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9_-]+", text.lower()))


def evaluate_scope_requirements(
    *,
    requirements: list[str],
    capabilities: list[CapabilityItem],
) -> ScopeEvaluationResult:
    active_caps = [c for c in capabilities if c.is_active]
    matched_codes: set[str] = set()
    matched_list: list[dict[str, object]] = []
    guardrail_flags: list[dict[str, object]] = []

    total_effort = Decimal("0.00")
    total_cost = Decimal("0.00")

    for req in requirements:
        req_clean = req.strip()
        if not req_clean:
            continue
        req_tokens = _tokenize(req_clean)
        req_matched = False

        for cap in active_caps:
            cap_keywords = {cap.code.lower(), cap.category.lower()}
            cap_keywords.update(t.strip().lower() for t in (cap.tags or []) if t.strip())
            cap_keywords.update(_tokenize(cap.name))

            if req_tokens.intersection(cap_keywords):
                req_matched = True
                if cap.code not in matched_codes:
                    matched_codes.add(cap.code)
                    effort = Decimal(cap.base_effort_days)
                    rate = Decimal(cap.unit_daily_rate)
                    line_cost = (effort * rate).quantize(Decimal("0.01"))
                    total_effort += effort
                    total_cost += line_cost
                    matched_list.append(
                        {
                            "code": cap.code,
                            "name": cap.name,
                            "effort_days": str(effort),
                            "line_cost": str(line_cost),
                        }
                    )

        if not req_matched:
            guardrail_flags.append(
                {
                    "code": "UNMAPPED_REQUIREMENT",
                    "severity": "MEDIUM",
                    "requirement": req_clean[:240],
                }
            )

    if total_effort >= _HIGH_EFFORT_THRESHOLD:
        risk_level = "HIGH"
    elif guardrail_flags or total_effort >= _MEDIUM_EFFORT_THRESHOLD:
        risk_level = "MEDIUM"
    else:
        risk_level = "LOW"

    return ScopeEvaluationResult(
        risk_level=risk_level,
        total_effort_days=total_effort.quantize(Decimal("0.01")),
        estimated_base_cost=total_cost.quantize(Decimal("0.01")),
        matched_capabilities=matched_list,
        guardrail_flags=guardrail_flags,
    )


async def get_latest_assessment(
    session: AsyncSession,
    *,
    opportunity_code: str,
) -> ScopeAssessment | None:
    normalized = opportunity_code.strip().upper()
    if not normalized:
        return None
    stmt = (
        select(ScopeAssessment)
        .where(ScopeAssessment.opportunity_code == normalized)
        .order_by(ScopeAssessment.created_at.desc(), ScopeAssessment.id.desc())
    )
    return (await session.execute(stmt)).scalars().first()
