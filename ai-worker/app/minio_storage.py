"""MinIO capture storage adapter with strict identifier validation and secret-safe repr."""

from __future__ import annotations

import io
import logging
import math
import re
from typing import Protocol

logger = logging.getLogger(__name__)

SAFE_IDENTIFIER_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}\Z")
SAFE_KEY_SEGMENT_PATTERN = re.compile(r"^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}\Z")
DEFAULT_CAPTURES_BUCKET = "smartroad-captures"
PLACEHOLDER_PREFIX = "CHANGE_ME"
DEFAULT_TIMEOUT_SECONDS = 10.0
DEFAULT_MAX_DOWNLOAD_BYTES = 5 * 1024 * 1024
MAX_OBJECT_KEY_LENGTH = 255
_DOWNLOAD_CHUNK_BYTES = 64 * 1024


class CaptureStorageError(RuntimeError):
    """Raised when uploading or downloading a capture image in object storage fails."""


class CaptureStorageNotConfiguredError(CaptureStorageError):
    """Raised when MinIO storage is invoked without valid configuration."""


class CaptureStoragePort(Protocol):
    """Port interface for storing and retrieving captured vehicle JPEG frames."""

    def upload_capture(self, camera_id: str, event_id: str, jpeg_bytes: bytes) -> str:
        """Persist a capture JPEG and return its object key."""
        ...

    def download_capture(
        self,
        object_key: str,
        *,
        max_bytes: int = DEFAULT_MAX_DOWNLOAD_BYTES,
    ) -> bytes:
        """Retrieve a capture JPEG by object key with a strict byte limit."""
        ...


def build_capture_object_key(camera_id: str, event_id: str) -> str:
    """Build a safe deterministic MinIO object key for a camera capture."""
    if not isinstance(camera_id, str) or not SAFE_IDENTIFIER_PATTERN.fullmatch(camera_id):
        raise ValueError("Invalid camera_id: expected 1..64 characters matching [A-Za-z0-9_-].")
    if not isinstance(event_id, str) or not SAFE_IDENTIFIER_PATTERN.fullmatch(event_id):
        raise ValueError("Invalid event_id: expected 1..64 characters matching [A-Za-z0-9_-].")
    return f"captures/{camera_id}/{event_id}.jpg"


def validate_capture_object_key(object_key: str) -> str:
    """Validate and normalize a MinIO capture object key against path traversal."""
    if not isinstance(object_key, str):
        raise ValueError("Invalid object_key: expected a string.")

    normalized = object_key.strip()
    if not normalized:
        raise ValueError("Invalid object_key: cannot be empty.")
    if len(normalized) > MAX_OBJECT_KEY_LENGTH:
        raise ValueError(
            f"Invalid object_key: length exceeds {MAX_OBJECT_KEY_LENGTH} characters."
        )
    if (
        "\x00" in object_key
        or "\\" in normalized
        or normalized.startswith("/")
        or ".." in normalized
    ):
        raise ValueError("Invalid object_key: contains forbidden path characters.")

    segments = normalized.split("/")
    for segment in segments:
        if not segment or not SAFE_KEY_SEGMENT_PATTERN.fullmatch(segment):
            raise ValueError(
                "Invalid object_key: each segment must match [A-Za-z0-9_-][A-Za-z0-9._-]{0,127}."
            )
    return normalized


def _is_valid_config_value(value: str) -> bool:
    stripped = value.strip() if isinstance(value, str) else ""
    return bool(stripped) and not stripped.upper().startswith(PLACEHOLDER_PREFIX)


def _close_response(response: object) -> None:
    """Ensure both close() and release_conn() are invoked on a MinIO response."""
    close_fn = getattr(response, "close", None)
    release_fn = getattr(response, "release_conn", None)
    try:
        if callable(close_fn):
            close_fn()
    except Exception as exc:  # pragma: no cover - defensive cleanup
        logger.debug("Failed to close MinIO response stream: %s", exc)
    try:
        if callable(release_fn):
            release_fn()
    except Exception as exc:  # pragma: no cover - defensive cleanup
        logger.debug("Failed to release MinIO HTTP connection: %s", exc)


def _read_bounded_response(
    response: object,
    max_bytes: int,
    bucket: str,
    object_key: str,
) -> bytes:
    """Read a MinIO response stream in 64 KiB chunks without exceeding max_bytes."""
    buffer = bytearray()
    remaining = max_bytes + 1
    while remaining > 0:
        chunk = response.read(min(_DOWNLOAD_CHUNK_BYTES, remaining))
        if not chunk:
            break
        if not isinstance(chunk, (bytes, bytearray)):
            raise CaptureStorageError(
                f"Unexpected non-bytes payload received for key '{object_key}'."
            )
        buffer.extend(chunk)
        remaining -= len(chunk)
        if len(buffer) > max_bytes:
            raise CaptureStorageError(
                f"Capture '{object_key}' exceeds maximum allowed size of {max_bytes} bytes."
            )

    if not buffer:
        raise CaptureStorageError(
            f"Capture '{object_key}' in bucket '{bucket}' is empty."
        )
    return bytes(buffer)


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

    def download_capture(
        self,
        object_key: str,
        *,
        max_bytes: int = DEFAULT_MAX_DOWNLOAD_BYTES,
    ) -> bytes:
        if isinstance(max_bytes, bool) or not isinstance(max_bytes, int) or max_bytes <= 0:
            raise ValueError("max_bytes must be an integer strictly greater than 0.")

        normalized_key = validate_capture_object_key(object_key)
        if not self.is_configured:
            raise CaptureStorageNotConfiguredError("MinIO capture storage is not configured.")

        client = self._get_client()
        response: object | None = None
        try:
            response = client.get_object(self._bucket, normalized_key)
            return _read_bounded_response(response, max_bytes, self._bucket, normalized_key)
        except CaptureStorageError:
            raise
        except Exception as exc:
            raise CaptureStorageError(
                f"Failed to download capture from bucket '{self._bucket}' at key '{normalized_key}'."
            ) from exc
        finally:
            if response is not None:
                _close_response(response)

