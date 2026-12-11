import httpx
import pytest

from app.core.config import Settings
from app.core.errors import AppError
from app.modules.document_ingestion.service import InMemoryObjectStore
from app.modules.document_ingestion.storage import S3ObjectStore, build_object_store


async def test_s3_object_store_put_get_and_sigv4_headers() -> None:
    blobs: dict[str, bytes] = {}
    captured_headers: list[httpx.Headers] = []

    def _handler(request: httpx.Request) -> httpx.Response:
        captured_headers.append(request.headers)
        if request.method == "PUT":
            blobs[request.url.path] = request.content
            return httpx.Response(200)
        if request.method == "GET":
            data = blobs.get(request.url.path)
            if data is None:
                return httpx.Response(404)
            return httpx.Response(200, content=data)
        return httpx.Response(405)

    store = S3ObjectStore(
        endpoint_url="http://minio.local:9000",
        bucket="scopeguard-docs",
        region="us-east-1",
        access_key="minioadmin",
        secret_key="miniosecret",
        transport=httpx.MockTransport(_handler),
    )

    payload = b"ScopeGuard S3 test payload"
    await store.put(key="documents/abc/rfp.txt", data=payload, content_type="text/plain")
    fetched = await store.get("documents/abc/rfp.txt")
    assert fetched == payload

    assert len(captured_headers) == 2
    for headers in captured_headers:
        assert headers["authorization"].startswith("AWS4-HMAC-SHA256 Credential=minioadmin/")
        assert "x-amz-date" in headers
        assert "x-amz-content-sha256" in headers

    with pytest.raises(KeyError):
        await store.get("documents/abc/missing.txt")


async def test_s3_object_store_raises_app_error_on_upstream_failure() -> None:
    def _fail_handler(request: httpx.Request) -> httpx.Response:
        _ = request
        return httpx.Response(503, text="Service Unavailable")

    store = S3ObjectStore(
        endpoint_url="http://minio.local:9000",
        bucket="scopeguard-docs",
        region="us-east-1",
        access_key="minioadmin",
        secret_key="miniosecret",
        transport=httpx.MockTransport(_fail_handler),
    )

    with pytest.raises(AppError) as put_exc:
        await store.put(key="documents/fail.txt", data=b"x", content_type="text/plain")
    assert put_exc.value.code == "STORAGE_UPLOAD_FAILED"
    assert put_exc.value.status_code == 502

    with pytest.raises(AppError) as get_exc:
        await store.get("documents/fail.txt")
    assert get_exc.value.code == "STORAGE_DOWNLOAD_FAILED"
    assert get_exc.value.status_code == 502


def test_storage_settings_validation_and_factory() -> None:
    mem_settings = Settings(
        app_env="test",
        database_url="sqlite+aiosqlite:///:memory:",
        object_store_backend="memory",
    )
    assert isinstance(build_object_store(mem_settings), InMemoryObjectStore)

    bad_s3 = Settings(
        app_env="development",
        database_url="sqlite+aiosqlite:///:memory:",
        object_store_backend="s3",
        s3_access_key="",
        s3_secret_key="",
    )
    with pytest.raises(ValueError, match="S3_ACCESS_KEY"):
        bad_s3.validate_startup_invariants()

    good_s3 = Settings(
        app_env="development",
        database_url="sqlite+aiosqlite:///:memory:",
        object_store_backend="s3",
        s3_endpoint_url="http://localhost:9000",
        s3_bucket="scopeguard-docs",
        s3_access_key="minioadmin",
        s3_secret_key="miniosecret",
    )
    good_s3.validate_startup_invariants()
    assert isinstance(build_object_store(good_s3), S3ObjectStore)
