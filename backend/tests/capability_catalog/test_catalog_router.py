from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.core.models
import app.modules.capability_catalog.models
import app.modules.identity_auth.models  # noqa: F401
from app.core.database import Base, get_db_session
from app.main import create_app
from app.modules.identity_auth.models import User
from app.modules.identity_auth.security import hash_password_async


async def test_capabilities_list_and_admin_idempotent_create() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    async with factory() as seed:
        seed.add_all(
            [
                User(
                    email="admin@scopeguard.local",
                    full_name="Admin",
                    password_hash=await hash_password_async("AdminPass#2026"),
                    roles=["ADMIN"],
                    is_active=True,
                ),
                User(
                    email="presales@scopeguard.local",
                    full_name="Presales",
                    password_hash=await hash_password_async("PresalesPass#2026"),
                    roles=["PRESALES"],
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
        unauth = await client.get("/api/capabilities")
        assert unauth.status_code == 401

        # Non-admin login & forbidden create
        ps_login = await client.post(
            "/api/auth/login",
            json={"email": "presales@scopeguard.local", "password": "PresalesPass#2026"},
        )
        ps_csrf = ps_login.json()["csrf_token"]
        forbidden = await client.post(
            "/api/capabilities",
            headers={"X-CSRF-Token": ps_csrf, "Idempotency-Key": "cap-create-1"},
            json={
                "code": "CAP-API-GW",
                "name": "API Gateway Setup",
                "category": "PLATFORM",
                "base_effort_days": "4.00",
                "unit_daily_rate": "1100.00",
            },
        )
        assert forbidden.status_code == 403

        # Admin login & idempotent create
        admin_login = await client.post(
            "/api/auth/login",
            json={"email": "admin@scopeguard.local", "password": "AdminPass#2026"},
        )
        admin_csrf = admin_login.json()["csrf_token"]
        payload = {
            "code": "CAP-API-GW",
            "name": "API Gateway Setup",
            "category": "PLATFORM",
            "description": "Kong/APISIX gateway rollout",
            "base_effort_days": "4.00",
            "unit_daily_rate": "1100.00",
            "min_margin_pct": "22.50",
            "required_roles": ["DELIVERY_LEAD"],
            "tags": ["gateway", "api"],
        }
        headers = {"X-CSRF-Token": admin_csrf, "Idempotency-Key": "cap-create-admin-1"}

        c1 = await client.post("/api/capabilities", headers=headers, json=payload)
        assert c1.status_code == 201
        created = c1.json()
        assert created["code"] == "CAP-API-GW"

        c2 = await client.post("/api/capabilities", headers=headers, json=payload)
        assert c2.status_code == 201
        assert c2.json()["id"] == created["id"]

        listed = await client.get("/api/capabilities")
        assert listed.status_code == 200
        assert len(listed.json()["items"]) == 1
