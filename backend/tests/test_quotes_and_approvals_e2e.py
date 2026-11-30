import uuid
from decimal import Decimal

from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.core.models
import app.modules.approval_workflow.models
import app.modules.document_ingestion.models
import app.modules.identity_auth.models
import app.modules.quoting_workbench.models
import app.modules.scope_analysis.models  # noqa: F401
from app.core.database import Base, get_db_session
from app.main import create_app
from app.modules.capability_catalog.models import CapabilityItem
from app.modules.identity_auth.models import User
from app.modules.identity_auth.security import hash_password_async


async def test_end_to_end_scope_quote_and_approval_flow() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    async with factory() as seed:
        seed.add_all(
            [
                User(
                    email="presales@scopeguard.local",
                    full_name="Presales Lead",
                    password_hash=await hash_password_async("PresalesPass#2026"),
                    roles=["PRESALES"],
                    is_active=True,
                ),
                User(
                    email="approver@scopeguard.local",
                    full_name="Sales Approver",
                    password_hash=await hash_password_async("ApproverPass#2026"),
                    roles=["SALES_LEAD"],
                    is_active=True,
                ),
                CapabilityItem(
                    id=uuid.uuid4(),
                    code="CAP-IAM-RBAC",
                    name="Enterprise IAM RBAC",
                    category="SECURITY",
                    base_effort_days=Decimal("10.00"),
                    unit_daily_rate=Decimal("1000.00"),
                    tags=["iam", "rbac"],
                    is_active=True,
                ),
            ]
        )
        await seed.commit()

    app = create_app()

    async def _override_session():  # type: ignore[no-untyped-def]
        async with factory() as s:
            yield s
            await s.commit()

    app.dependency_overrides[get_db_session] = _override_session

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        ps_login = await client.post(
            "/api/auth/login",
            json={"email": "presales@scopeguard.local", "password": "PresalesPass#2026"},
        )
        ps_csrf = ps_login.json()["csrf_token"]

        scope_res = await client.post(
            "/api/scope-assessments/evaluate",
            headers={"X-CSRF-Token": ps_csrf, "Idempotency-Key": "e2e-scope-1"},
            json={
                "opportunity_code": "OPP-E2E-01",
                "requirements": ["Need enterprise IAM RBAC"],
            },
        )
        assert scope_res.status_code == 201
        assessment_id = scope_res.json()["id"]

        quote_res = await client.post(
            "/api/quotes/calculate",
            headers={"X-CSRF-Token": ps_csrf, "Idempotency-Key": "e2e-quote-1"},
            json={
                "opportunity_code": "OPP-E2E-01",
                "assessment_id": assessment_id,
                "discount_pct": "15.00",
                "target_margin_pct": "20.00",
            },
        )
        assert quote_res.status_code == 201
        quote_data = quote_res.json()
        assert quote_data["requires_approval"] is True
        assert quote_data["approval_id"] is not None
        approval_id = quote_data["approval_id"]

        # Switch to approver session
        await client.post(
            "/api/auth/logout",
            headers={"X-CSRF-Token": ps_csrf},
        )
        app_login = await client.post(
            "/api/auth/login",
            json={"email": "approver@scopeguard.local", "password": "ApproverPass#2026"},
        )
        app_csrf = app_login.json()["csrf_token"]

        pending_list = await client.get("/api/approvals", params={"status": "PENDING"})
        assert pending_list.status_code == 200
        assert any(item["id"] == approval_id for item in pending_list.json()["items"])

        decide_res = await client.post(
            f"/api/approvals/{approval_id}/decide",
            headers={"X-CSRF-Token": app_csrf, "Idempotency-Key": "e2e-decide-1"},
            json={"decision": "APPROVED", "comment": "Approved exception"},
        )
        assert decide_res.status_code == 200
        assert decide_res.json()["status"] == "APPROVED"
