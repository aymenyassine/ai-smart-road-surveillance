"""MinIO object storage adapter for IoT camera captures."""

from __future__ import annotations

import io
import math
import os
import re
from collections.abc import Mapping
from typing import Any, Protocol, runtime_checkable

SAFE_IDENTIFIER_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
DEFAULT_CAPTURES_BUCKET = "smartroad-captures"
PLACEHOLDER_PREFIX = "CHANGE_ME"
DEFAULT_TIMEOUT_SECONDS = 10.0

_TRUE_ENV_VALUES = frozenset({"1", "true", "yes", "on"})


class IoTStorageError(RuntimeError):
    """Raised when uploading a capture to object storage fails."""


class IoTStorageNotConfiguredError(IoTStorageError):
    """Raised when capture object storage is not configured."""


@runtime_checkable
class CaptureObjectStoragePort(Protocol):
    """Port for storing raw JPEG camera captures in object storage."""

    @property
    def is_configured(self) -> bool:
        """Return True when the storage adapter is ready to accept uploads."""

    def upload_capture(
        self,
        camera_id: str,
        event_id: str,
        jpeg_bytes: bytes,
    ) -> str:
        """Store a JPEG capture and return its object key."""


def build_capture_object_key(camera_id: str, event_id: str) -> str:
    """Build a safe object key for a camera capture."""
    if not isinstance(camera_id, str) or not SAFE_IDENTIFIER_PATTERN.fullmatch(camera_id):
        raise ValueError("Invalid camera_id: must match ^[A-Za-z0-9_-]{1,64}$")
    if not isinstance(event_id, str) or not SAFE_IDENTIFIER_PATTERN.fullmatch(event_id):
        raise ValueError("Invalid event_id: must match ^[A-Za-z0-9_-]{1,64}$")
    return f"captures/{camera_id}/{event_id}.jpg"


def _is_valid_config_value(value: str) -> bool:
    """Return True when a configuration value is non-empty and not a placeholder."""
    if not isinstance(value, str):
        return False
    stripped = value.strip()
    if not stripped:
        return False
    return not stripped.upper().startswith(PLACEHOLDER_PREFIX)


def _normalize_endpoint(endpoint: str, secure: bool) -> tuple[str, bool]:
    """Strip any HTTP scheme from the endpoint and enforce TLS for https://."""
    cleaned = endpoint.strip()
    lowered = cleaned.lower()
    if lowered.startswith("https://"):
        return cleaned[len("https://") :].rstrip("/"), True
    if lowered.startswith("http://"):
        return cleaned[len("http://") :].rstrip("/"), secure
    return cleaned.rstrip("/"), secure


def _validate_timeout(timeout_seconds: float) -> float:
    """Validate that the network timeout is a finite positive number."""
    if isinstance(timeout_seconds, bool) or not isinstance(timeout_seconds, (int, float)):
        raise ValueError("timeout_seconds must be a finite positive number")
    timeout_float = float(timeout_seconds)
    if not math.isfinite(timeout_float) or timeout_float <= 0:
        raise ValueError("timeout_seconds must be a finite positive number")
    return timeout_float


class IoTMinioStorage:
    """MinIO adapter for persisting IoT camera captures."""

    def __init__(
        self,
        endpoint: str,
        access_key: str,
        secret_key: str,
        bucket: str = DEFAULT_CAPTURES_BUCKET,
        secure: bool = False,
        client: object | None = None,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
    ) -> None:
        self._timeout_seconds = _validate_timeout(timeout_seconds)
        normalized_endpoint, resolved_secure = _normalize_endpoint(endpoint, bool(secure))
        self._endpoint = normalized_endpoint
        self._access_key = access_key.strip()
        self._secret_key = secret_key.strip()
        self._bucket = bucket.strip()
        self._secure = resolved_secure
        self._client: Any = client

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> IoTMinioStorage:
        """Build a storage adapter from environment variables."""
        source = os.environ if env is None else env
        endpoint = source.get("MINIO_ENDPOINT", "")
        access_key = source.get("MINIO_ACCESS_KEY", "")
        secret_key = source.get("MINIO_SECRET_KEY", "")
        bucket = source.get("MINIO_BUCKET_CAPTURES", DEFAULT_CAPTURES_BUCKET)
        secure = source.get("MINIO_SECURE", "").strip().lower() in _TRUE_ENV_VALUES
        raw_timeout = source.get("MINIO_TIMEOUT_SECONDS", "").strip()
        timeout_seconds = float(raw_timeout) if raw_timeout else DEFAULT_TIMEOUT_SECONDS
        return cls(
            endpoint=endpoint,
            access_key=access_key,
            secret_key=secret_key,
            bucket=bucket,
            secure=secure,
            timeout_seconds=timeout_seconds,
        )

    def __repr__(self) -> str:
        return (
            "IoTMinioStorage("
            f"endpoint={self._endpoint!r}, "
            f"bucket={self._bucket!r}, "
            f"secure={self._secure!r}, "
            f"configured={self.is_configured!r}, "
            f"timeout_seconds={self._timeout_seconds!r}"
            ")"
        )

    @property
    def is_configured(self) -> bool:
        """Return True when an injected client or valid MinIO credentials exist."""
        if self._client is not None:
            return True
        return all(
            _is_valid_config_value(value)
            for value in (
                self._endpoint,
                self._access_key,
                self._secret_key,
                self._bucket,
            )
        )

    def _get_client(self) -> Any:
        if self._client is not None:
            return self._client
        if not self.is_configured:
            raise IoTStorageNotConfiguredError("MinIO capture storage is not configured")
        try:
            from minio import Minio
            import urllib3
        except ImportError as exc:
            raise IoTStorageError("MinIO client dependencies are not installed") from exc

        http_client = urllib3.PoolManager(
            timeout=urllib3.Timeout(
                connect=min(5.0, self._timeout_seconds),
                read=self._timeout_seconds,
            )
        )
        self._client = Minio(
            self._endpoint,
            access_key=self._access_key,
            secret_key=self._secret_key,
            secure=self._secure,
            http_client=http_client,
        )
        return self._client

    def upload_capture(
        self,
        camera_id: str,
        event_id: str,
        jpeg_bytes: bytes,
    ) -> str:
        """Upload raw JPEG bytes to MinIO and return the object key."""
        if not isinstance(jpeg_bytes, (bytes, bytearray)) or len(jpeg_bytes) == 0:
            raise ValueError("jpeg_bytes must be non-empty bytes")
        object_key = build_capture_object_key(camera_id, event_id)
        if not self.is_configured:
            raise IoTStorageNotConfiguredError("MinIO capture storage is not configured")

        client = self._get_client()
        try:
            client.put_object(
                self._bucket,
                object_key,
                io.BytesIO(jpeg_bytes),
                length=len(jpeg_bytes),
                content_type="image/jpeg",
            )
        except IoTStorageError:
            raise
        except Exception as exc:
            raise IoTStorageError(
                f"Failed to upload capture {object_key} ({type(exc).__name__})"
            ) from None
        return object_key
