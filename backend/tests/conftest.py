import os
from collections.abc import AsyncIterator
from typing import Any

import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncEngine

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///:memory:")

from app.core.database import dispose_default_engine

_ORIG_ASYNC_ENGINE_INIT = AsyncEngine.__init__
_TEST_ENGINES: list[AsyncEngine] | None = None


def _tracked_async_engine_init(self: AsyncEngine, *args: Any, **kwargs: Any) -> None:
    _ORIG_ASYNC_ENGINE_INIT(self, *args, **kwargs)
    if _TEST_ENGINES is not None:
        _TEST_ENGINES.append(self)


AsyncEngine.__init__ = _tracked_async_engine_init  # type: ignore[method-assign]


@pytest_asyncio.fixture(autouse=True)
async def _cleanup_async_engines() -> AsyncIterator[None]:
    global _TEST_ENGINES
    tracked: list[AsyncEngine] = []
    _TEST_ENGINES = tracked
    try:
        yield
    finally:
        _TEST_ENGINES = None
        await dispose_default_engine()
        for engine in tracked:
            await engine.dispose()
