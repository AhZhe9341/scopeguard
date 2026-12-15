from collections.abc import AsyncGenerator

from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import get_db_session
from app.main import create_app


async def test_health_live_ready_and_request_id_headers() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    app = create_app()

    async def _override_session() -> AsyncGenerator[AsyncSession, None]:
        async with factory() as session:
            yield session

    app.dependency_overrides[get_db_session] = _override_session
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            live = await client.get("/health/live")
            assert live.status_code == 200
            assert live.json() == {"status": "ok"}
            assert live.headers.get("X-Request-ID")

            ready = await client.get("/health/ready", headers={"X-Request-ID": "trace-abc-123"})
            assert ready.status_code == 200
            assert ready.json() == {"status": "ok", "checks": {"database": "ok"}}
            assert ready.headers.get("X-Request-ID") == "trace-abc-123"
    finally:
        await engine.dispose()


async def test_health_ready_returns_503_when_db_unavailable() -> None:
    app = create_app()

    class _BrokenSession:
        async def execute(self, *_args: object, **_kwargs: object) -> None:
            raise RuntimeError("db unreachable")

        async def rollback(self) -> None:
            return None

    async def _override_broken() -> AsyncGenerator[object, None]:
        yield _BrokenSession()

    app.dependency_overrides[get_db_session] = _override_broken
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        ready = await client.get("/health/ready")
        assert ready.status_code == 503
        assert ready.json() == {"status": "degraded", "checks": {"database": "error"}}
        assert ready.headers.get("X-Request-ID")
