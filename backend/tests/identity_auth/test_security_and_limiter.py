import pytest

from app.modules.identity_auth.rate_limiter import build_login_bucket_keys
from app.modules.identity_auth.security import (
    generate_opaque_token,
    hash_password_async,
    hash_token,
    verify_csrf_token,
    verify_password_async,
)


async def test_password_hash_and_verify_roundtrip() -> None:
    hashed = await hash_password_async("StrongPass#2026!")
    assert hashed != "StrongPass#2026!"
    assert hashed.startswith("$argon2")

    assert await verify_password_async("StrongPass#2026!", hashed) is True
    assert await verify_password_async("WrongPass#2026!", hashed) is False


async def test_rejects_blank_password() -> None:
    with pytest.raises(ValueError):
        await hash_password_async("   ")


def test_opaque_token_hash_and_csrf_verification() -> None:
    raw_token = generate_opaque_token()
    csrf_token = generate_opaque_token()
    csrf_hash = hash_token(csrf_token)

    assert len(raw_token) >= 32
    assert len(hash_token(raw_token)) == 64
    assert verify_csrf_token(csrf_token, csrf_hash) is True
    assert verify_csrf_token("tampered-token", csrf_hash) is False


def test_build_login_bucket_keys_normalizes_email_and_ip() -> None:
    email_key, ip_key = build_login_bucket_keys(
        email="  User.One@Example.COM ",
        client_ip=" 198.51.100.24 ",
    )
    assert email_key.startswith("login:email:")
    assert ip_key == "login:ip:198.51.100.24"
