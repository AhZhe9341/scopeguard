import uuid

from fastapi import APIRouter, Depends, Header, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.core.idempotency import execute_idempotent
from app.modules.approval_workflow.models import ApprovalRequest
from app.modules.approval_workflow.service import decide_approval_request
from app.modules.identity_auth.models import User
from app.modules.identity_auth.router import get_current_user, require_csrf, require_roles

router = APIRouter(prefix="/api/approvals", tags=["approval-workflow"])


class DecideApprovalRequest(BaseModel):
    decision: str = Field(min_length=3, max_length=24)
    comment: str | None = Field(default=None, max_length=2000)


class ApprovalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    opportunity_code: str
    subject_type: str
    subject_id: uuid.UUID
    reason: str
    status: str
    decision_comment: str | None


class ApprovalListResponse(BaseModel):
    items: list[ApprovalResponse]


@router.get("", response_model=ApprovalListResponse)
async def list_approvals(
    status: str | None = Query(default=None),
    session: AsyncSession = Depends(get_db_session),
    _current_user: User = Depends(get_current_user),
) -> ApprovalListResponse:
    stmt = select(ApprovalRequest).order_by(ApprovalRequest.created_at.desc())
    if status:
        stmt = stmt.where(ApprovalRequest.status == status.strip().upper())
    rows = list((await session.execute(stmt)).scalars().all())
    return ApprovalListResponse(items=[ApprovalResponse.model_validate(r) for r in rows])


@router.post(
    "/{approval_id}/decide",
    response_model=ApprovalResponse,
    dependencies=[Depends(require_csrf)],
)
async def decide_approval(
    approval_id: uuid.UUID,
    payload: DecideApprovalRequest,
    response: Response,
    idempotency_key: str = Header(alias="Idempotency-Key"),
    session: AsyncSession = Depends(get_db_session),
    approver: User = Depends(require_roles("SALES_LEAD", "DELIVERY_LEAD", "ADMIN")),
) -> ApprovalResponse:
    normalized_decision = payload.decision.strip().upper()
    request_dict: dict[str, object] = {
        "approval_id": str(approval_id),
        "decision": normalized_decision,
        "comment": payload.comment,
    }

    async def _run_decide() -> tuple[int, dict[str, object]]:
        record = await decide_approval_request(
            session,
            approval_id=approval_id,
            decision=normalized_decision,
            decided_by_user_id=approver.id,
            comment=payload.comment,
        )
        body: dict[str, object] = {
            "id": str(record.id),
            "opportunity_code": record.opportunity_code,
            "subject_type": record.subject_type,
            "subject_id": str(record.subject_id),
            "reason": record.reason,
            "status": record.status,
            "decision_comment": record.decision_comment,
        }
        return 200, body

    status_code, body = await execute_idempotent(
        session,
        actor_user_id=approver.id,
        scope="approvals.decide",
        idempotency_key=idempotency_key,
        request_payload=request_dict,
        operation=_run_decide,
    )
    response.status_code = status_code
    return ApprovalResponse.model_validate(body)
