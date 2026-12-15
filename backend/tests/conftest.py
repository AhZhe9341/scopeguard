import os
from collections.abc import AsyncIterator

import pytest_asyncio

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///:memory:")

from app.core.database import dispose_default_engine  # noqa: E402


@pytest_asyncio.fixture(autouse=True)
async def _cleanup_default_engine() -> AsyncIterator[None]:
    yield
    await dispose_default_engine()
