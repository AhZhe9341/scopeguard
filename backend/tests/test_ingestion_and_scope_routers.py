import uuid
from decimal import Decimal

from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.core.models
import app.modules.document_ingestion.models
import app.modules.identity_auth.models
import app.modules.scope_analysis.models  # noqa: F401
from app.core.database import Base, get_db_session
from app.main import create_app
from app.modules.capability_catalog.models import CapabilityItem
from app.modules.identity_auth.models import User
from app.modules.identity_auth.security import hash_password_async


async def test_document_upload_and_scope_evaluation_endpoints() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    async with factory() as seed:
        seed.add(
            User(
                email="presales@scopeguard.local",
                full_name="Presales Engineer",
                password_hash=await hash_password_async("PresalesPass#2026"),
                roles=["PRESALES"],
                is_active=True,
            )
        )
        seed.add(
            CapabilityItem(
                id=uuid.uuid4(),
                code="CAP-SSO-OIDC",
                name="Enterprise SSO OIDC",
                category="SECURITY",
                base_effort_days=Decimal("4.00"),
                unit_daily_rate=Decimal("1000.00"),
                tags=["sso", "oidc"],
                is_active=True,
            )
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
        login = await client.post(
            "/api/auth/login",
            json={"email": "presales@scopeguard.local", "password": "PresalesPass#2026"},
        )
        assert login.status_code == 200
        csrf = login.json()["csrf_token"]

        upload_resp = await client.post(
            "/api/documents",
            headers={"X-CSRF-Token": csrf, "Idempotency-Key": "doc-up-1"},
            json={
                "opportunity_code": "opp-2026-88",
                "title": "Enterprise RFP",
                "filename": "rfp.md",
                "mime_type": "text/markdown",
                "content_text": "# RFP\nNeed OIDC SSO integration.",
            },
        )
        assert upload_resp.status_code == 201
        doc_id = upload_resp.json()["id"]

        list_resp = await client.get("/api/documents", params={"opportunity_code": "OPP-2026-88"})
        assert list_resp.status_code == 200
        assert [item["id"] for item in list_resp.json()["items"]] == [doc_id]

        eval_resp = await client.post(
            "/api/scope-assessments/evaluate",
            headers={"X-CSRF-Token": csrf, "Idempotency-Key": "scope-eval-1"},
            json={
                "opportunity_code": "OPP-2026-88",
                "document_id": doc_id,
                "requirements": ["Support OIDC SSO", "Custom data lake ETL"],
                "notes": "Initial draft",
            },
        )
        assert eval_resp.status_code == 201
        eval_data = eval_resp.json()
        assert Decimal(str(eval_data["total_effort_days"])) == Decimal("4.00")
        assert Decimal(str(eval_data["estimated_base_cost"])) == Decimal("4000.00")

        latest_resp = await client.get(
            "/api/scope-assessments/latest",
            params={"opportunity_code": "OPP-2026-88"},
        )
        assert latest_resp.status_code == 200
        assert latest_resp.json()["id"] == eval_data["id"]
