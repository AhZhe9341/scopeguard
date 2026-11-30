from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.core.models
import app.modules.identity_auth.models  # noqa: F401
from app.core.database import Base, get_db_session
from app.main import create_app
from app.modules.identity_auth.models import User
from app.modules.identity_auth.security import hash_password_async


async def test_login_me_and_logout_via_http_with_csrf() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    async with factory() as seed_session:
        seed_session.add(
            User(
                email="admin@example.com",
                full_name="Admin User",
                password_hash=await hash_password_async("AdminPass#2026"),
                roles=["ADMIN"],
                preferred_locale="zh-CN",
                is_active=True,
            )
        )
        await seed_session.commit()

    app = create_app()

    async def _override_session():  # type: ignore[no-untyped-def]
        async with factory() as s:
            yield s
            await s.commit()

    app.dependency_overrides[get_db_session] = _override_session

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        unauth_me = await client.get("/api/auth/me")
        assert unauth_me.status_code == 401
        assert unauth_me.json()["error"]["code"] == "AUTH_SESSION_INVALID"

        login_resp = await client.post(
            "/api/auth/login",
            json={"email": "admin@example.com", "password": "AdminPass#2026"},
        )
        assert login_resp.status_code == 200
        login_data = login_resp.json()
        csrf_token = login_data["csrf_token"]
        assert login_data["user"]["email"] == "admin@example.com"
        assert "sg_session" in login_resp.cookies

        me_resp = await client.get("/api/auth/me")
        assert me_resp.status_code == 200
        assert me_resp.json()["email"] == "admin@example.com"

        logout_no_csrf = await client.post("/api/auth/logout")
        assert logout_no_csrf.status_code == 403
        assert logout_no_csrf.json()["error"]["code"] == "AUTH_CSRF_INVALID"

        logout_ok = await client.post(
            "/api/auth/logout",
            headers={"X-CSRF-Token": csrf_token},
        )
        assert logout_ok.status_code == 200

        me_after_logout = await client.get("/api/auth/me")
        assert me_after_logout.status_code == 401
