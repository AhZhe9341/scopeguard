from functools import lru_cache
from urllib.parse import urlparse

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = Field(default="development", pattern=r"^(development|staging|production|test)$")
    app_base_url: str = Field(default="http://localhost:8080")
    cors_allowed_origins: str = Field(default="http://127.0.0.1:3000,http://localhost:3000")

    # Session & Cookie
    session_cookie_name: str = Field(default="sg_session", min_length=3, max_length=64)
    session_cookie_secure: bool = Field(default=False)
    session_idle_ttl_seconds: int = Field(default=7 * 24 * 3600, ge=300, le=90 * 24 * 3600)
    session_max_ttl_seconds: int = Field(default=30 * 24 * 3600, ge=3600, le=365 * 24 * 3600)

    # PostgreSQL
    database_url: str = Field(min_length=10)

    # Object Storage (memory for tests/dry-runs, s3 for MinIO/AWS S3)
    object_store_backend: str = Field(default="memory", pattern=r"^(memory|s3)$")
    s3_endpoint_url: str = Field(default="http://localhost:9000")
    s3_bucket: str = Field(default="scopeguard-docs", min_length=1)
    s3_region: str = Field(default="us-east-1", min_length=1)
    s3_access_key: str = Field(default="")
    s3_secret_key: str = Field(default="")

    # Email (SMTP)
    smtp_host: str = Field(default="localhost", min_length=1)
    smtp_port: int = Field(default=1025, ge=1, le=65535)
    smtp_username: str = Field(default="")
    smtp_password: str = Field(default="")
    smtp_use_tls: bool = Field(default=False)
    mail_from: str = Field(default="noreply@scopeguard.local", min_length=3)

    # ZDR OpenAI-compatible LLM
    llm_base_url: str = Field(default="https://api.openai.com/v1")
    llm_api_key: str = Field(default="")
    llm_model_name: str = Field(default="gpt-4o-mini", min_length=1)
    llm_allowed_zdr_hosts: str = Field(default="")

    @field_validator("llm_base_url", "s3_endpoint_url")
    @classmethod
    def validate_http_url(cls, value: str) -> str:
        parsed = urlparse(value.strip())
        if parsed.scheme not in {"https", "http"} or not parsed.hostname:
            raise ValueError("URL must be a valid HTTP(S) URL with a hostname.")
        return value.rstrip("/")

    @field_validator("cors_allowed_origins")
    @classmethod
    def validate_cors_allowed_origins(cls, value: str) -> str:
        origins: list[str] = []
        for raw_origin in value.split(","):
            origin = raw_origin.strip()
            if not origin:
                continue
            if "*" in origin:
                raise ValueError(
                    "CORS_ALLOWED_ORIGINS cannot contain wildcard '*' when credentials are enabled."
                )
            parsed = urlparse(origin)
            if (
                parsed.scheme not in {"https", "http"}
                or not parsed.hostname
                or parsed.username is not None
                or parsed.password is not None
                or parsed.path not in {"", "/"}
                or parsed.params
                or parsed.query
                or parsed.fragment
            ):
                raise ValueError(
                    f"CORS_ALLOWED_ORIGINS entry '{origin}' must be a valid HTTP(S) origin."
                )
            origins.append(origin.rstrip("/"))
        return ",".join(origins)

    def cors_origin_list(self) -> list[str]:
        return [origin for origin in self.cors_allowed_origins.split(",") if origin]

    def allowed_zdr_host_set(self) -> set[str]:
        return {
            host.strip().lower() for host in self.llm_allowed_zdr_hosts.split(",") if host.strip()
        }

    def validate_startup_invariants(self) -> None:
        if self.session_max_ttl_seconds < self.session_idle_ttl_seconds:
            raise ValueError("SESSION_MAX_TTL_SECONDS must be >= SESSION_IDLE_TTL_SECONDS.")

        if self.object_store_backend == "s3" and (
            not self.s3_access_key.strip() or not self.s3_secret_key.strip()
        ):
            raise ValueError(
                "S3_ACCESS_KEY and S3_SECRET_KEY must be set when OBJECT_STORE_BACKEND=s3."
            )

        if self.app_env in {"staging", "production"} and not self.session_cookie_secure:
            raise ValueError(f"SESSION_COOKIE_SECURE must be true in {self.app_env}.")

        if self.app_env == "production":
            if not self.llm_api_key.strip() or self.llm_api_key == "change-me-in-env":
                raise ValueError("LLM_API_KEY must be explicitly set in production.")
            allowed_hosts = self.allowed_zdr_host_set()
            llm_host = (urlparse(self.llm_base_url).hostname or "").lower()
            if not allowed_hosts or llm_host not in allowed_hosts:
                raise ValueError(f"LLM host '{llm_host}' is not listed in LLM_ALLOWED_ZDR_HOSTS.")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
