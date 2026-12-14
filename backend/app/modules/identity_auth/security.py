import hashlib
import hmac
import secrets
from concurrent.futures import ThreadPoolExecutor

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

_PASSWORD_HASHER = PasswordHasher()
_ARGON2_EXECUTOR = ThreadPoolExecutor(max_workers=4, thread_name_prefix="argon2-pool")
# Precomputed dummy hash to equalize timing when a login target user does not exist.
DUMMY_PASSWORD_HASH: str = _PASSWORD_HASHER.hash("scopeguard-dummy-timing-guard-v1")


def _hash_password_sync(plain_password: str) -> str:
    return _PASSWORD_HASHER.hash(plain_password)


def _verify_password_sync(plain_password: str, password_hash: str) -> bool:
    try:
        return bool(_PASSWORD_HASHER.verify(password_hash, plain_password))
    except (VerifyMismatchError, InvalidHashError):
        return False


async def hash_password_async(plain_password: str) -> str:
    if not plain_password or not plain_password.strip():
        raise ValueError("Password must not be empty.")
    if len(plain_password.encode("utf-8")) > 1024:
        raise ValueError("Password exceeds maximum byte length.")
    import asyncio

    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(_ARGON2_EXECUTOR, _hash_password_sync, plain_password)


async def verify_password_async(plain_password: str, password_hash: str) -> bool:
    if not plain_password or not password_hash:
        return False
    import asyncio

    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        _ARGON2_EXECUTOR, _verify_password_sync, plain_password, password_hash
    )


def generate_opaque_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def derive_csrf_token(raw_session_token: str) -> str:
    return hmac.new(
        raw_session_token.encode("utf-8"),
        b"scopeguard:csrf:v1",
        hashlib.sha256,
    ).hexdigest()


def verify_csrf_token(submitted_token: str, expected_token_hash: str) -> bool:
    if not submitted_token or not expected_token_hash:
        return False
    actual_hash = hash_token(submitted_token)
    return hmac.compare_digest(actual_hash, expected_token_hash)
