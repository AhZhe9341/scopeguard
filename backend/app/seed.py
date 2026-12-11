import asyncio
import os
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.modules.capability_catalog.models import CapabilityItem
from app.modules.identity_auth.models import User
from app.modules.identity_auth.security import hash_password_async


@dataclass(frozen=True, slots=True)
class CapabilitySeedSpec:
    code: str
    name: str
    category: str
    description: str
    base_effort_days: Decimal
    unit_daily_rate: Decimal
    min_margin_pct: Decimal
    required_roles: tuple[str, ...]
    tags: tuple[str, ...]


DEFAULT_CAPABILITIES: tuple[CapabilitySeedSpec, ...] = (
    CapabilitySeedSpec(
        code="CAP-SSO-OIDC",
        name="Enterprise SSO (OIDC / SAML)",
        category="SECURITY",
        description="Single sign-on integration with enterprise identity providers.",
        base_effort_days=Decimal("5.00"),
        unit_daily_rate=Decimal("1200.00"),
        min_margin_pct=Decimal("25.00"),
        required_roles=("SECURITY_ENGINEER", "BACKEND_ENGINEER"),
        tags=("sso", "oidc", "saml", "iam"),
    ),
    CapabilitySeedSpec(
        code="CAP-AUDIT-LOG",
        name="Immutable Compliance Audit Trail",
        category="GOVERNANCE",
        description="Tamper-evident audit logging and exportable compliance reports.",
        base_effort_days=Decimal("4.00"),
        unit_daily_rate=Decimal("1100.00"),
        min_margin_pct=Decimal("25.00"),
        required_roles=("BACKEND_ENGINEER",),
        tags=("audit", "compliance", "soc2", "iso27001"),
    ),
    CapabilitySeedSpec(
        code="CAP-DATA-MIGRATION",
        name="Legacy Data Migration & Reconciliation",
        category="DATA",
        description="Structured ETL migration with automated row-count and hash reconciliation.",
        base_effort_days=Decimal("8.00"),
        unit_daily_rate=Decimal("1150.00"),
        min_margin_pct=Decimal("20.00"),
        required_roles=("DATA_ENGINEER", "DELIVERY_LEAD"),
        tags=("migration", "etl", "data", "legacy"),
    ),
    CapabilitySeedSpec(
        code="CAP-API-INTEGRATION",
        name="ERP / CRM Bi-Directional API Integration",
        category="INTEGRATION",
        description="Idempotent webhook and REST synchronization with customer ERP/CRM.",
        base_effort_days=Decimal("6.00"),
        unit_daily_rate=Decimal("1150.00"),
        min_margin_pct=Decimal("22.00"),
        required_roles=("BACKEND_ENGINEER", "SOLUTION_ARCHITECT"),
        tags=("api", "erp", "crm", "webhook", "integration"),
    ),
)


@dataclass(frozen=True, slots=True)
class SeedSummary:
    admin_created: bool
    capabilities_created: int
    capabilities_skipped: int


async def seed_baseline_data(
    session: AsyncSession,
    *,
    admin_email: str,
    admin_password: str,
    admin_full_name: str = "ScopeGuard Admin",
) -> SeedSummary:
    normalized_email = admin_email.strip().lower()
    if not normalized_email or "@" not in normalized_email:
        raise ValueError("SEED_ADMIN_EMAIL must be a valid email address.")
    if len(admin_password) < 12:
        raise ValueError("SEED_ADMIN_PASSWORD must be at least 12 characters.")

    existing_admin = (
        await session.execute(select(User).where(User.email == normalized_email))
    ).scalar_one_or_none()

    admin_created = False
    if existing_admin is None:
        session.add(
            User(
                email=normalized_email,
                full_name=admin_full_name.strip() or "ScopeGuard Admin",
                password_hash=await hash_password_async(admin_password),
                roles=["ADMIN", "PRESALES", "SALES_LEAD", "DELIVERY_LEAD"],
                is_active=True,
            )
        )
        admin_created = True

    existing_codes = set((await session.execute(select(CapabilityItem.code))).scalars().all())
    created = 0
    skipped = 0
    for spec in DEFAULT_CAPABILITIES:
        if spec.code in existing_codes:
            skipped += 1
            continue
        session.add(
            CapabilityItem(
                code=spec.code,
                name=spec.name,
                category=spec.category,
                description=spec.description,
                base_effort_days=spec.base_effort_days,
                unit_daily_rate=spec.unit_daily_rate,
                min_margin_pct=spec.min_margin_pct,
                required_roles=list(spec.required_roles),
                tags=list(spec.tags),
                version=1,
                is_active=True,
            )
        )
        created += 1

    await session.flush()
    return SeedSummary(
        admin_created=admin_created,
        capabilities_created=created,
        capabilities_skipped=skipped,
    )


async def run_seed_cli() -> SeedSummary:
    settings = get_settings()
    admin_email = os.getenv("SEED_ADMIN_EMAIL", "admin@scopeguard.local")
    admin_password = os.getenv("SEED_ADMIN_PASSWORD", "")
    admin_full_name = os.getenv("SEED_ADMIN_NAME", "ScopeGuard Admin")

    engine = create_async_engine(settings.database_url)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)
    try:
        async with factory() as session:
            summary = await seed_baseline_data(
                session,
                admin_email=admin_email,
                admin_password=admin_password,
                admin_full_name=admin_full_name,
            )
            await session.commit()
            return summary
    finally:
        await engine.dispose()


if __name__ == "__main__":
    result = asyncio.run(run_seed_cli())
    print(
        f"Seed complete: admin_created={result.admin_created}, "
        f"capabilities_created={result.capabilities_created}, "
        f"capabilities_skipped={result.capabilities_skipped}"
    )
