"""MinIO capture storage adapter with strict identifier validation and secret-safe repr."""

from __future__ import annotations

import io
import math
import re
from typing import Protocol

SAFE_IDENTIFIER_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
DEFAULT_CAPTURES_BUCKET = "smartroad-captures"
PLACEHOLDER_PREFIX = "CHANGE_ME"
DEFAULT_TIMEOUT_SECONDS = 10.0


class CaptureStorageError(RuntimeError):
    """Raised when uploading a capture image to object storage fails."""


class CaptureStorageNotConfiguredError(CaptureStorageError):
    """Raised when MinIO storage is invoked without valid configuration."""


class CaptureStoragePort(Protocol):
    """Port interface for storing captured vehicle JPEG frames."""

    def upload_capture(self, camera_id: str, event_id: str, jpeg_bytes: bytes) -> str:
        """Persist a capture JPEG and return its object key."""
        ...


def build_capture_object_key(camera_id: str, event_id: str) -> str:
    """Build a safe deterministic MinIO object key for a camera capture."""
    if not isinstance(camera_id, str) or not SAFE_IDENTIFIER_PATTERN.match(camera_id):
        raise ValueError("Invalid camera_id: expected 1..64 characters matching [A-Za-z0-9_-].")
    if not isinstance(event_id, str) or not SAFE_IDENTIFIER_PATTERN.match(event_id):
        raise ValueError("Invalid event_id: expected 1..64 characters matching [A-Za-z0-9_-].")
    return f"captures/{camera_id}/{event_id}.jpg"


def _is_valid_config_value(value: str) -> bool:
    return bool(value) and not value.startswith(PLACEHOLDER_PREFIX)


class MinioCaptureStorage:
    """MinIO adapter implementing CaptureStoragePort with lazy client initialization."""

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
        if (
            isinstance(timeout_seconds, bool)
            or not math.isfinite(timeout_seconds)
            or timeout_seconds <= 0
        ):
            raise ValueError("timeout_seconds must be a finite number strictly greater than 0.")
        self._endpoint = endpoint.strip()
        self._access_key = access_key.strip()
        self._secret_key = secret_key.strip()
        self._bucket = bucket.strip()
        self._secure = bool(secure)
        self._client = client
        self._timeout_seconds = float(timeout_seconds)

    def __repr__(self) -> str:
        return (
            f"MinioCaptureStorage(endpoint={self._endpoint!r}, "
            f"bucket={self._bucket!r}, secure={self._secure!r}, "
            f"configured={self.is_configured!r})"
        )

    @property
    def is_configured(self) -> bool:
        if self._client is not None:
            return True
        return all(
            _is_valid_config_value(value)
            for value in (self._endpoint, self._access_key, self._secret_key, self._bucket)
        )

    def _get_client(self) -> object:
        if self._client is not None:
            return self._client
        if not self.is_configured:
            raise CaptureStorageNotConfiguredError("MinIO capture storage is not configured.")

        try:
            from minio import Minio
            import urllib3
        except ImportError as exc:
            raise CaptureStorageError("MinIO SDK is not installed.") from exc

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

    def upload_capture(self, camera_id: str, event_id: str, jpeg_bytes: bytes) -> str:
        if not isinstance(jpeg_bytes, (bytes, bytearray)) or len(jpeg_bytes) == 0:
            raise ValueError("jpeg_bytes must be a non-empty bytes payload.")

        object_key = build_capture_object_key(camera_id, event_id)
        if not self.is_configured:
            raise CaptureStorageNotConfiguredError("MinIO capture storage is not configured.")

        client = self._get_client()
        payload = bytes(jpeg_bytes)
        try:
            client.put_object(
                self._bucket,
                object_key,
                io.BytesIO(payload),
                length=len(payload),
                content_type="image/jpeg",
            )
        except CaptureStorageError:
            raise
        except Exception as exc:
            raise CaptureStorageError(
                f"Failed to upload capture to bucket '{self._bucket}' at key '{object_key}'."
            ) from exc

        return object_key
