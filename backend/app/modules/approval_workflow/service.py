import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_log
from app.core.errors import AppError
from app.modules.approval_workflow.models import ApprovalRequest


async def create_approval_request(
    session: AsyncSession,
    *,
    opportunity_code: str,
    subject_type: str,
    subject_id: uuid.UUID,
    reason: str,
    requested_by_user_id: uuid.UUID,
    context_snapshot: dict[str, object] | None = None,
) -> ApprovalRequest:
    normalized_opp = opportunity_code.strip().upper()
    record = ApprovalRequest(
        opportunity_code=normalized_opp,
        subject_type=subject_type.strip().upper(),
        subject_id=subject_id,
        reason=reason.strip(),
        status="PENDING",
        context_snapshot=dict(context_snapshot or {}),
        requested_by_user_id=requested_by_user_id,
    )
    session.add(record)
    await session.flush()

    await record_audit_log(
        session,
        module="approval_workflow",
        entity_type="approval_request",
        entity_id=str(record.id),
        action="APPROVAL_REQUESTED",
        actor_user_id=requested_by_user_id,
        after_state={"opportunity_code": record.opportunity_code, "status": record.status},
    )
    return record


async def decide_approval_request(
    session: AsyncSession,
    *,
    approval_id: uuid.UUID,
    decision: str,
    decided_by_user_id: uuid.UUID,
    comment: str | None = None,
    now: datetime | None = None,
) -> ApprovalRequest:
    normalized_decision = decision.strip().upper()
    if normalized_decision not in {"APPROVED", "REJECTED"}:
        raise AppError(
            code="APPROVAL_INVALID_DECISION",
            message="Decision must be APPROVED or REJECTED.",
            status_code=400,
        )

    stmt = select(ApprovalRequest).where(ApprovalRequest.id == approval_id)
    record = (await session.execute(stmt)).scalar_one_or_none()
    if record is None:
        raise AppError(
            code="APPROVAL_NOT_FOUND",
            message="Approval request not found.",
            status_code=404,
        )

    if record.status != "PENDING":
        raise AppError(
            code="APPROVAL_ALREADY_DECIDED",
            message=f"Approval request is already in final status '{record.status}'.",
            status_code=409,
        )

    previous_status = record.status
    decided_time = now or datetime.now(UTC)
    record.status = normalized_decision
    record.decided_by_user_id = decided_by_user_id
    record.decision_comment = comment.strip() if comment else None
    record.decided_at = decided_time
    await session.flush()

    await record_audit_log(
        session,
        module="approval_workflow",
        entity_type="approval_request",
        entity_id=str(record.id),
        action=f"APPROVAL_{normalized_decision}",
        actor_user_id=decided_by_user_id,
        before_state={"status": previous_status},
        after_state={"status": record.status, "comment": record.decision_comment},
    )
    return record
