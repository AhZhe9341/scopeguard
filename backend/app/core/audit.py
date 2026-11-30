import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import AuditLog


async def record_audit_log(
    session: AsyncSession,
    *,
    module: str,
    entity_type: str,
    entity_id: str,
    action: str,
    actor_user_id: uuid.UUID | None = None,
    correlation_id: str | None = None,
    before_state: dict[str, object] | None = None,
    after_state: dict[str, object] | None = None,
) -> AuditLog:
    entry = AuditLog(
        module=module,
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        actor_user_id=actor_user_id,
        correlation_id=correlation_id,
        before_state=before_state,
        after_state=after_state,
    )
    session.add(entry)
    await session.flush()
    return entry
