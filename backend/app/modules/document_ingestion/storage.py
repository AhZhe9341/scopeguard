import hashlib
import hmac
from datetime import UTC, datetime
from typing import Protocol
from urllib.parse import quote, urlparse

import httpx

from app.core.config import Settings
from app.core.errors import AppError


class ObjectStore(Protocol):
    async def put(self, *, key: str, data: bytes, content_type: str) -> None: ...

    async def get(self, key: str) -> bytes: ...

    async def delete(self, key: str) -> None: ...


class InMemoryObjectStore:
    """In-memory object store for unit tests and local dry runs."""

    def __init__(self) -> None:
        self._blobs: dict[str, bytes] = {}

    async def put(self, *, key: str, data: bytes, content_type: str) -> None:
        _ = content_type
        self._blobs[key] = bytes(data)

    async def get(self, key: str) -> bytes:
        if key not in self._blobs:
            raise KeyError(f"Object not found: {key}")
        return bytes(self._blobs[key])

    async def delete(self, key: str) -> None:
        self._blobs.pop(key, None)


_DEFAULT_MEMORY_STORE = InMemoryObjectStore()


def _hmac_sha256(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _signing_key(secret_key: str, date_stamp: str, region: str, service: str) -> bytes:
    k_date = _hmac_sha256(f"AWS4{secret_key}".encode(), date_stamp)
    k_region = _hmac_sha256(k_date, region)
    k_service = _hmac_sha256(k_region, service)
    return _hmac_sha256(k_service, "aws4_request")


class S3ObjectStore:
    """Async S3/MinIO-compatible object store using AWS Signature Version 4 over httpx."""

    def __init__(
        self,
        *,
        endpoint_url: str,
        bucket: str,
        region: str,
        access_key: str,
        secret_key: str,
        timeout_seconds: float = 15.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._endpoint_url = endpoint_url.rstrip("/")
        self._bucket = bucket.strip("/")
        self._region = region.strip()
        self._access_key = access_key
        self._secret_key = secret_key
        self._timeout_seconds = timeout_seconds
        self._transport = transport

        parsed = urlparse(self._endpoint_url)
        self._host = parsed.netloc

    def _build_signed_headers(
        self,
        *,
        method: str,
        canonical_uri: str,
        payload_hash: str,
        extra_headers: dict[str, str] | None = None,
    ) -> dict[str, str]:
        now = datetime.now(UTC)
        amz_date = now.strftime("%Y%m%dT%H%M%SZ")
        date_stamp = now.strftime("%Y%m%d")

        headers: dict[str, str] = {
            "host": self._host,
            "x-amz-content-sha256": payload_hash,
            "x-amz-date": amz_date,
        }
        if extra_headers:
            for k, v in extra_headers.items():
                headers[k.lower()] = v.strip()

        sorted_keys = sorted(headers.keys())
        canonical_headers = "".join(f"{k}:{headers[k]}\n" for k in sorted_keys)
        signed_headers = ";".join(sorted_keys)

        canonical_request = "\n".join(
            [
                method,
                canonical_uri,
                "",
                canonical_headers,
                signed_headers,
                payload_hash,
            ]
        )
        credential_scope = f"{date_stamp}/{self._region}/s3/aws4_request"
        string_to_sign = "\n".join(
            [
                "AWS4-HMAC-SHA256",
                amz_date,
                credential_scope,
                hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
            ]
        )
        sig_key = _signing_key(self._secret_key, date_stamp, self._region, "s3")
        signature = hmac.new(sig_key, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

        headers["authorization"] = (
            f"AWS4-HMAC-SHA256 Credential={self._access_key}/{credential_scope}, "
            f"SignedHeaders={signed_headers}, Signature={signature}"
        )
        return headers

    def _object_uri(self, key: str) -> tuple[str, str]:
        normalized_key = key.lstrip("/")
        quoted_key = quote(normalized_key, safe="/-_.~")
        canonical_uri = f"/{self._bucket}/{quoted_key}"
        return canonical_uri, f"{self._endpoint_url}{canonical_uri}"

    async def put(self, *, key: str, data: bytes, content_type: str) -> None:
        canonical_uri, url = self._object_uri(key)
        payload_hash = hashlib.sha256(data).hexdigest()
        headers = self._build_signed_headers(
            method="PUT",
            canonical_uri=canonical_uri,
            payload_hash=payload_hash,
            extra_headers={"content-type": content_type},
        )
        async with httpx.AsyncClient(
            timeout=self._timeout_seconds, transport=self._transport
        ) as client:
            resp = await client.put(url, content=data, headers=headers)
        if resp.status_code not in {200, 201, 204}:
            raise AppError(
                code="STORAGE_UPLOAD_FAILED",
                message=f"Object storage upload failed with status {resp.status_code}.",
                status_code=502,
            )

    async def get(self, key: str) -> bytes:
        canonical_uri, url = self._object_uri(key)
        payload_hash = hashlib.sha256(b"").hexdigest()
        headers = self._build_signed_headers(
            method="GET",
            canonical_uri=canonical_uri,
            payload_hash=payload_hash,
        )
        async with httpx.AsyncClient(
            timeout=self._timeout_seconds, transport=self._transport
        ) as client:
            resp = await client.get(url, headers=headers)
        if resp.status_code == 404:
            raise KeyError(f"Object not found: {key}")
        if resp.status_code != 200:
            raise AppError(
                code="STORAGE_DOWNLOAD_FAILED",
                message=f"Object storage download failed with status {resp.status_code}.",
                status_code=502,
            )
        return resp.content



    async def delete(self, key: str) -> None:
        canonical_uri, url = self._object_uri(key)
        payload_hash = hashlib.sha256(b"").hexdigest()
        headers = self._build_signed_headers(
            method="DELETE",
            canonical_uri=canonical_uri,
            payload_hash=payload_hash,
        )
        async with httpx.AsyncClient(
            timeout=self._timeout_seconds, transport=self._transport
        ) as client:
            resp = await client.delete(url, headers=headers)
        if resp.status_code not in {200, 204, 404}:
            raise AppError(
                code="STORAGE_DELETE_FAILED",
                message=f"Object storage delete failed with status {resp.status_code}.",
                status_code=502,
            )


def build_object_store(settings: Settings) -> ObjectStore:
    if settings.object_store_backend == "s3":
        return S3ObjectStore(
            endpoint_url=settings.s3_endpoint_url,
            bucket=settings.s3_bucket,
            region=settings.s3_region,
            access_key=settings.s3_access_key,
            secret_key=settings.s3_secret_key,
        )
    return _DEFAULT_MEMORY_STORE
