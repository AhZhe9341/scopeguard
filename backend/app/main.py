from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.core.database import get_session_factory
from app.core.errors import register_exception_handlers
from app.core.mailer import ConsoleMemoryEmailSender, EmailSender, SmtpEmailSender
from app.modules.approval_workflow.router import router as approval_router
from app.modules.capability_catalog.router import router as capability_router
from app.modules.document_ingestion.router import router as document_router
from app.modules.identity_auth.router import router as auth_router
from app.modules.quoting_workbench.router import router as quote_router
from app.modules.scope_analysis.router import router as scope_router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    settings.validate_startup_invariants()
    app.state.settings = settings
    app.state.session_factory = get_session_factory()
    mailer: EmailSender
    if settings.app_env == "test":
        mailer = ConsoleMemoryEmailSender()
    else:
        mailer = SmtpEmailSender(
            host=settings.smtp_host,
            port=settings.smtp_port,
            mail_from=settings.mail_from,
            username=settings.smtp_username,
            password=settings.smtp_password,
            use_tls=settings.smtp_use_tls,
        )
    app.state.mailer = mailer
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="ScopeGuard API", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list(),
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Accept", "Content-Type", "X-CSRF-Token", "Idempotency-Key"],
    )
    register_exception_handlers(app)
    app.include_router(auth_router)
    app.include_router(capability_router)
    app.include_router(document_router)
    app.include_router(scope_router)
    app.include_router(quote_router)
    app.include_router(approval_router)

    @app.get("/health", tags=["system"])
    async def healthcheck() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
