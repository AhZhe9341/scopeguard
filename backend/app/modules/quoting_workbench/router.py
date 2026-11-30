import uuid
from datetime import UTC, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, Header, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_log
from app.core.database import get_db_session
from app.core.errors import AppError
from app.core.idempotency import execute_idempotent
from app.core.models import EmailOutbox
from app.modules.approval_workflow.service import create_approval_request
from app.modules.identity_auth.models import User
from app.modules.identity_auth.router import require_csrf, require_roles
from app.modules.identity_auth.service import list_active_users_by_roles
from app.modules.quoting_workbench.models import QuoteDraft
from app.modules.quoting_workbench.service import calculate_quote_summary
from app.modules.scope_analysis.models import ScopeAssessment

router = APIRouter(prefix="/api/quotes", tags=["quoting-workbench"])


class CalculateQuoteRequest(BaseModel):
    opportunity_code: str = Field(min_length=2, max_length=64)
    assessment_id: uuid.UUID | None = None
    base_cost_total: Decimal | None = Field(default=None, ge=Decimal("0"))
    discount_pct: Decimal = Field(default=Decimal("0.00"), ge=Decimal("0"), le=Decimal("100"))
    target_margin_pct: Decimal = Field(
        default=Decimal("20.00"), ge=Decimal("0"), le=Decimal("99.99")
    )
    currency: str = Field(default="USD", min_length=3, max_length=8)


class QuoteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    opportunity_code: str
    assessment_id: uuid.UUID | None
    currency: str
    base_cost_total: Decimal
    discount_pct: Decimal
    quoted_total: Decimal
    margin_pct: Decimal
    requires_approval: bool
    approval_id: uuid.UUID | None
    status: str


@router.post(
    "/calculate",
    response_model=QuoteResponse,
    status_code=201,
    dependencies=[Depends(require_csrf)],
)
async def calculate_quote(
    payload: CalculateQuoteRequest,
    response: Response,
    idempotency_key: str = Header(alias="Idempotency-Key"),
    session: AsyncSession = Depends(get_db_session),
    user: User = Depends(require_roles("PRESALES", "SALES_LEAD", "DELIVERY_LEAD", "ADMIN")),
) -> QuoteResponse:
    normalized_opp = payload.opportunity_code.strip().upper()
    normalized_curr = payload.currency.strip().upper()
    request_dict: dict[str, object] = {
        "opportunity_code": normalized_opp,
        "assessment_id": str(payload.assessment_id) if payload.assessment_id else None,
        "base_cost_total": str(payload.base_cost_total)
        if payload.base_cost_total is not None
        else None,
        "discount_pct": str(payload.discount_pct),
        "target_margin_pct": str(payload.target_margin_pct),
        "currency": normalized_curr,
    }

    async def _run_calc() -> tuple[int, dict[str, object]]:
        cost = payload.base_cost_total
        line_items: list[dict[str, object]] = []
        if payload.assessment_id is not None:
            assessment = (
                await session.execute(
                    select(ScopeAssessment).where(ScopeAssessment.id == payload.assessment_id)
                )
            ).scalar_one_or_none()
            if assessment is None:
                raise AppError(
                    code="SCOPE_ASSESSMENT_NOT_FOUND",
                    message="Referenced scope assessment does not exist.",
                    status_code=404,
                )
            cost = Decimal(assessment.estimated_base_cost)
            line_items = list(assessment.matched_capabilities or [])

        if cost is None:
            raise AppError(
                code="QUOTE_COST_REQUIRED",
                message="Either assessment_id or base_cost_total must be provided.",
                status_code=400,
            )

        summary = calculate_quote_summary(
            base_cost_total=cost,
            discount_pct=payload.discount_pct,
            target_margin_pct=payload.target_margin_pct,
        )
        draft = QuoteDraft(
            opportunity_code=normalized_opp,
            assessment_id=payload.assessment_id,
            currency=normalized_curr,
            base_cost_total=summary.base_cost_total,
            discount_pct=summary.discount_pct,
            quoted_total=summary.quoted_total,
            margin_pct=summary.margin_pct,
            requires_approval=summary.requires_approval,
            line_items=line_items,
            status="PENDING_APPROVAL" if summary.requires_approval else "DRAFT",
            created_by_user_id=user.id,
        )
        session.add(draft)
        await session.flush()

        approval_id: uuid.UUID | None = None
        if summary.requires_approval:
            req = await create_approval_request(
                session,
                opportunity_code=normalized_opp,
                subject_type="QUOTE_DRAFT",
                subject_id=draft.id,
                reason=(
                    f"Margin {summary.margin_pct}% is below target {payload.target_margin_pct}%."
                ),
                requested_by_user_id=user.id,
                context_snapshot={
                    "quote_id": str(draft.id),
                    "quoted_total": str(summary.quoted_total),
                    "margin_pct": str(summary.margin_pct),
                },
            )
            approval_id = req.id

            approvers = await list_active_users_by_roles(
                session, roles=["SALES_LEAD", "DELIVERY_LEAD", "ADMIN"]
            )
            now = datetime.now(UTC)
            for approver in approvers:
                session.add(
                    EmailOutbox(
                        message_key=f"approval-{req.id}-{approver.id}",
                        to_email=approver.email,
                        locale=approver.preferred_locale or "en",
                        subject=f"[ScopeGuard] Approval Required for {normalized_opp}",
                        body_text=(
                            f"Quote {draft.id} for {normalized_opp} requires approval "
                            f"(margin {summary.margin_pct}%)."
                        ),
                        body_html=(
                            f"<p>Quote <b>{draft.id}</b> for <b>{normalized_opp}</b> "
                            f"requires approval (margin {summary.margin_pct}%).</p>"
                        ),
                        status="PENDING",
                        attempts=0,
                        max_attempts=5,
                        next_attempt_at=now,
                    )
                )

        await record_audit_log(
            session,
            module="quoting_workbench",
            entity_type="quote_draft",
            entity_id=str(draft.id),
            action="QUOTE_CALCULATED",
            actor_user_id=user.id,
            after_state={
                "opportunity_code": draft.opportunity_code,
                "quoted_total": str(draft.quoted_total),
                "margin_pct": str(draft.margin_pct),
                "requires_approval": draft.requires_approval,
            },
        )

        body: dict[str, object] = {
            "id": str(draft.id),
            "opportunity_code": draft.opportunity_code,
            "assessment_id": str(draft.assessment_id) if draft.assessment_id else None,
            "currency": draft.currency,
            "base_cost_total": str(draft.base_cost_total),
            "discount_pct": str(draft.discount_pct),
            "quoted_total": str(draft.quoted_total),
            "margin_pct": str(draft.margin_pct),
            "requires_approval": draft.requires_approval,
            "approval_id": str(approval_id) if approval_id else None,
            "status": draft.status,
        }
        return 201, body

    status_code, body = await execute_idempotent(
        session,
        actor_user_id=user.id,
        scope="quotes.calculate",
        idempotency_key=idempotency_key,
        request_payload=request_dict,
        operation=_run_calc,
    )
    response.status_code = status_code
    return QuoteResponse.model_validate(body)
