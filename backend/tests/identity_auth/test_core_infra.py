import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import Settings
from app.core.errors import AppError
from app.core.mailer import ConsoleMemoryEmailSender, EmailPayload
from app.main import create_app


def test_production_startup_rejects_unlisted_zdr_host() -> None:
    settings = Settings(
        app_env="production",
        database_url="postgresql+asyncpg://u:p@localhost:5432/db",
        session_cookie_secure=True,
        llm_api_key="prod-secret-key",
        llm_base_url="https://untrusted-host.example.com/v1",
        llm_allowed_zdr_hosts="api.openai.com,eastus.api.cognitive.microsoft.com",
    )
    with pytest.raises(ValueError, match="LLM_ALLOWED_ZDR_HOSTS"):
        settings.validate_startup_invariants()


def test_production_startup_accepts_allowlisted_zdr_host() -> None:
    settings = Settings(
        app_env="production",
        database_url="postgresql+asyncpg://u:p@localhost:5432/db",
        session_cookie_secure=True,
        llm_api_key="prod-secret-key",
        llm_base_url="https://api.openai.com/v1/",
        llm_allowed_zdr_hosts="api.openai.com",
    )
    settings.validate_startup_invariants()
    assert settings.llm_base_url == "https://api.openai.com/v1"


async def test_health_and_standard_error_envelope() -> None:
    app = create_app()

    @app.get("/boom")
    async def boom() -> None:
        raise AppError(
            code="AUTH_INVALID_CREDENTIALS",
            message="Invalid email or password.",
            status_code=401,
        )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        health = await client.get("/health")
        assert health.status_code == 200
        assert health.json() == {"status": "ok"}

        err = await client.get("/boom")
        assert err.status_code == 401
        assert err.json() == {
            "error": {
                "code": "AUTH_INVALID_CREDENTIALS",
                "message": "Invalid email or password.",
                "details": None,
            }
        }


async def test_console_memory_email_sender_records_messages() -> None:
    sender = ConsoleMemoryEmailSender()
    payload = EmailPayload(
        to_email="presales@example.com",
        subject="ScopeGuard Invitation",
        body_text="Activate at https://app.example.com/activate?token=abc",
        body_html="<p>Activate at <a href='https://app.example.com/activate?token=abc'>link</a></p>",
    )
    await sender.send(payload)
    assert len(sender.sent_messages) == 1
    assert sender.sent_messages[0].to_email == "presales@example.com"


def test_cors_rejects_wildcard_origin() -> None:
    with pytest.raises(ValueError, match="wildcard"):
        Settings(
            database_url="sqlite+aiosqlite:///./test.db",
            cors_allowed_origins="*",
        )


async def test_cors_preflight_enforces_origin_and_header_allowlists() -> None:
    app = create_app()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        allowed = await client.options(
            "/api/auth/login",
            headers={
                "Origin": "http://127.0.0.1:3000",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Content-Type, X-CSRF-Token, Idempotency-Key",
            },
        )
        assert allowed.status_code == 200
        assert allowed.headers.get("access-control-allow-origin") == "http://127.0.0.1:3000"
        assert allowed.headers.get("access-control-allow-credentials") == "true"

        disallowed_header = await client.options(
            "/api/auth/login",
            headers={
                "Origin": "http://127.0.0.1:3000",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "X-Disallowed-Header",
            },
        )
        assert disallowed_header.status_code == 400

        disallowed_origin = await client.options(
            "/api/auth/login",
            headers={
                "Origin": "https://evil.example.com",
                "Access-Control-Request-Method": "POST",
            },
        )
        assert disallowed_origin.headers.get("access-control-allow-origin") is None


@pytest.mark.parametrize(
    "invalid_origin",
    [
        "https://app.example.com/workbench",
        "https://app.example.com?foo=bar",
        "https://app.example.com#section",
        "https://user:pass@app.example.com",
    ],
)
def test_cors_rejects_origins_with_path_query_or_credentials(invalid_origin: str) -> None:
    with pytest.raises(ValueError, match="origin"):
        Settings(
            database_url="sqlite+aiosqlite:///./test.db",
            cors_allowed_origins=invalid_origin,
        )
