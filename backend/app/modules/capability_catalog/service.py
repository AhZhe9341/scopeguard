from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.capability_catalog.models import CapabilityItem


async def list_active_capabilities(
    session: AsyncSession,
    *,
    category: str | None = None,
) -> list[CapabilityItem]:
    """Read-only capability lookup contract for downstream scope & quoting modules."""
    stmt = select(CapabilityItem).where(CapabilityItem.is_active.is_(True))
    if category:
        stmt = stmt.where(CapabilityItem.category == category.strip().upper())
    stmt = stmt.order_by(CapabilityItem.code.asc())
    return list((await session.execute(stmt)).scalars().all())


async def get_capability_by_code(
    session: AsyncSession,
    *,
    code: str,
) -> CapabilityItem | None:
    normalized_code = code.strip().upper()
    if not normalized_code:
        return None
    stmt = select(CapabilityItem).where(
        CapabilityItem.code == normalized_code,
        CapabilityItem.is_active.is_(True),
    )
    return (await session.execute(stmt)).scalar_one_or_none()
