from collections.abc import AsyncGenerator
from typing import Any

from sqlalchemy import DateTime, func
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool
from sqlalchemy.sql.expression import FunctionElement
from sqlalchemy.types import TypeEngine

from app.core.config import get_settings


class Base(DeclarativeBase):
    pass


class _UtcTimestamp(FunctionElement[Any]):
    type: TypeEngine[Any] = DateTime(timezone=True)
    inherit_cache = True


@compiles(_UtcTimestamp, "default")
def _compile_utc_timestamp_default(element: _UtcTimestamp, compiler: Any, **kw: Any) -> str:
    return str(compiler.process(func.now(), **kw))


@compiles(_UtcTimestamp, "sqlite")
def _compile_utc_timestamp_sqlite(element: _UtcTimestamp, compiler: Any, **kw: Any) -> str:
    return str(compiler.process(func.current_timestamp(), **kw))


def utc_timestamp_default() -> FunctionElement[Any]:
    return _UtcTimestamp()


def build_engine(database_url: str | None = None) -> AsyncEngine:
    settings = get_settings()
    url = database_url or settings.database_url
    if url.startswith("sqlite"):
        return create_async_engine(url, pool_pre_ping=True)
    if settings.app_env == "test":
        return create_async_engine(url, poolclass=NullPool)
    return create_async_engine(
        url,
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=10,
    )


def build_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )


_default_engine: AsyncEngine | None = None
_default_session_factory: async_sessionmaker[AsyncSession] | None = None


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    global _default_engine, _default_session_factory
    if _default_session_factory is None:
        _default_engine = build_engine()
        _default_session_factory = build_session_factory(_default_engine)
    return _default_session_factory


async def dispose_default_engine() -> None:
    global _default_engine, _default_session_factory
    engine = _default_engine
    _default_engine = None
    _default_session_factory = None
    if engine is not None:
        await engine.dispose()


async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    factory = get_session_factory()
    async with factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
