import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends, Header, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_log
from app.core.database import get_db_session
from app.core.errors import AppError
from app.core.idempotency import execute_idempotent
from app.modules.capability_catalog.models import CapabilityItem
from app.modules.capability_catalog.service import list_active_capabilities
from app.modules.identity_auth.models import User
from app.modules.identity_auth.router import get_current_user, require_csrf, require_roles

router = APIRouter(prefix="/api/capabilities", tags=["capability-catalog"])


class CreateCapabilityRequest(BaseModel):
    code: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=160)
    category: str = Field(min_length=2, max_length=64)
    description: str = Field(default="", max_length=4000)
    base_effort_days: Decimal = Field(gt=Decimal("0"), le=Decimal("9999.99"))
    unit_daily_rate: Decimal = Field(gt=Decimal("0"), le=Decimal("9999999999.99"))
    min_margin_pct: Decimal = Field(default=Decimal("20.00"), ge=Decimal("0"), le=Decimal("99.99"))
    required_roles: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)


class CapabilityResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    category: str
    description: str
    base_effort_days: Decimal
    unit_daily_rate: Decimal
    min_margin_pct: Decimal
    required_roles: list[str]
    tags: list[str]
    version: int
    is_active: bool


class CapabilityListResponse(BaseModel):
    items: list[CapabilityResponse]


@router.get("", response_model=CapabilityListResponse)
async def list_capabilities(
    category: str | None = Query(default=None),
    session: AsyncSession = Depends(get_db_session),
    _current_user: User = Depends(get_current_user),
) -> CapabilityListResponse:
    rows = await list_active_capabilities(session, category=category)
    return CapabilityListResponse(items=[CapabilityResponse.model_validate(row) for row in rows])


@router.post(
    "",
    response_model=CapabilityResponse,
    status_code=201,
    dependencies=[Depends(require_csrf)],
)
async def create_capability(
    payload: CreateCapabilityRequest,
    response: Response,
    idempotency_key: str = Header(alias="Idempotency-Key"),
    session: AsyncSession = Depends(get_db_session),
    admin_user: User = Depends(require_roles("ADMIN")),
) -> CapabilityResponse:
    normalized_code = payload.code.strip().upper()
    request_dict: dict[str, object] = {
        "code": normalized_code,
        "name": payload.name.strip(),
        "category": payload.category.strip().upper(),
        "description": payload.description,
        "base_effort_days": str(payload.base_effort_days),
        "unit_daily_rate": str(payload.unit_daily_rate),
        "min_margin_pct": str(payload.min_margin_pct),
        "required_roles": payload.required_roles,
        "tags": payload.tags,
    }

    async def _run_create() -> tuple[int, dict[str, object]]:
        existing = (
            await session.execute(
                select(CapabilityItem).where(CapabilityItem.code == normalized_code)
            )
        ).scalar_one_or_none()
        if existing is not None:
            raise AppError(
                code="CAPABILITY_CODE_CONFLICT",
                message=f"Capability code '{normalized_code}' already exists.",
                status_code=409,
            )

        item = CapabilityItem(
            code=normalized_code,
            name=payload.name.strip(),
            category=payload.category.strip().upper(),
            description=payload.description,
            base_effort_days=payload.base_effort_days,
            unit_daily_rate=payload.unit_daily_rate,
            min_margin_pct=payload.min_margin_pct,
            required_roles=payload.required_roles,
            tags=payload.tags,
            is_active=True,
        )
        session.add(item)
        await session.flush()

        await record_audit_log(
            session,
            module="capability_catalog",
            entity_type="capability_item",
            entity_id=str(item.id),
            action="CAPABILITY_CREATED",
            actor_user_id=admin_user.id,
            after_state={"code": item.code, "category": item.category},
        )

        body: dict[str, object] = {
            "id": str(item.id),
            "code": item.code,
            "name": item.name,
            "category": item.category,
            "description": item.description,
            "base_effort_days": str(item.base_effort_days),
            "unit_daily_rate": str(item.unit_daily_rate),
            "min_margin_pct": str(item.min_margin_pct),
            "required_roles": list(item.required_roles),
            "tags": list(item.tags),
            "version": item.version,
            "is_active": item.is_active,
        }
        return 201, body

    status_code, body = await execute_idempotent(
        session,
        actor_user_id=admin_user.id,
        scope="capabilities.create",
        idempotency_key=idempotency_key,
        request_payload=request_dict,
        operation=_run_create,
    )
    response.status_code = status_code
    return CapabilityResponse.model_validate(body)
