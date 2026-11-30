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
