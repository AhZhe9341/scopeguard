import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends, Header, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_log
from app.core.database import get_db_session
from app.core.errors import AppError
from app.core.idempotency import execute_idempotent
from app.modules.capability_catalog.service import list_active_capabilities
from app.modules.identity_auth.models import User
from app.modules.identity_auth.router import get_current_user, require_csrf, require_roles
from app.modules.scope_analysis.models import ScopeAssessment
from app.modules.scope_analysis.service import evaluate_scope_requirements, get_latest_assessment

router = APIRouter(prefix="/api/scope-assessments", tags=["scope-analysis"])


class EvaluateScopeRequest(BaseModel):
    opportunity_code: str = Field(min_length=2, max_length=64)
    document_id: uuid.UUID | None = None
    requirements: list[str] = Field(min_length=1, max_length=200)
    notes: str = Field(default="", max_length=2000)


class ScopeAssessmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    opportunity_code: str
    document_id: uuid.UUID | None
    risk_level: str
    total_effort_days: Decimal
    estimated_base_cost: Decimal
    matched_capabilities: list[dict[str, object]]
    guardrail_flags: list[dict[str, object]]
    notes: str


@router.get("/latest", response_model=ScopeAssessmentResponse)
async def read_latest_assessment(
    opportunity_code: str = Query(min_length=1),
    session: AsyncSession = Depends(get_db_session),
    _current_user: User = Depends(get_current_user),
) -> ScopeAssessmentResponse:
    latest = await get_latest_assessment(session, opportunity_code=opportunity_code)
    if latest is None:
        raise AppError(
            code="SCOPE_ASSESSMENT_NOT_FOUND",
            message="No scope assessment found for this opportunity.",
            status_code=404,
        )
    return ScopeAssessmentResponse.model_validate(latest)


@router.post(
    "/evaluate",
    response_model=ScopeAssessmentResponse,
    status_code=201,
    dependencies=[Depends(require_csrf)],
)
async def evaluate_scope(
    payload: EvaluateScopeRequest,
    response: Response,
    idempotency_key: str = Header(alias="Idempotency-Key"),
    session: AsyncSession = Depends(get_db_session),
    user: User = Depends(require_roles("PRESALES", "SALES_LEAD", "DELIVERY_LEAD", "ADMIN")),
) -> ScopeAssessmentResponse:
    normalized_opp = payload.opportunity_code.strip().upper()
    request_dict: dict[str, object] = {
        "opportunity_code": normalized_opp,
        "document_id": str(payload.document_id) if payload.document_id else None,
        "requirements": payload.requirements,
        "notes": payload.notes,
    }

    async def _run_eval() -> tuple[int, dict[str, object]]:
        capabilities = await list_active_capabilities(session)
        eval_res = evaluate_scope_requirements(
            requirements=payload.requirements,
            capabilities=capabilities,
        )
        assessment = ScopeAssessment(
            opportunity_code=normalized_opp,
            document_id=payload.document_id,
            risk_level=eval_res.risk_level,
            total_effort_days=eval_res.total_effort_days,
            estimated_base_cost=eval_res.estimated_base_cost,
            matched_capabilities=eval_res.matched_capabilities,
            guardrail_flags=eval_res.guardrail_flags,
            notes=payload.notes,
            created_by_user_id=user.id,
        )
        session.add(assessment)
        await session.flush()

        await record_audit_log(
            session,
            module="scope_analysis",
            entity_type="scope_assessment",
            entity_id=str(assessment.id),
            action="SCOPE_ASSESSED",
            actor_user_id=user.id,
            after_state={
                "opportunity_code": assessment.opportunity_code,
                "risk_level": assessment.risk_level,
                "total_effort_days": str(assessment.total_effort_days),
            },
        )

        body: dict[str, object] = {
            "id": str(assessment.id),
            "opportunity_code": assessment.opportunity_code,
            "document_id": str(assessment.document_id) if assessment.document_id else None,
            "risk_level": assessment.risk_level,
            "total_effort_days": str(assessment.total_effort_days),
            "estimated_base_cost": str(assessment.estimated_base_cost),
            "matched_capabilities": assessment.matched_capabilities,
            "guardrail_flags": assessment.guardrail_flags,
            "notes": assessment.notes,
        }
        return 201, body

    status_code, body = await execute_idempotent(
        session,
        actor_user_id=user.id,
        scope="scope_assessments.evaluate",
        idempotency_key=idempotency_key,
        request_payload=request_dict,
        operation=_run_eval,
    )
    response.status_code = status_code
    return ScopeAssessmentResponse.model_validate(body)
