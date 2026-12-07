"""MQTT-to-Redis Streams bridge for vehicle passage events."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
import json
import logging
import math
import re
import threading
from typing import Protocol

from app.minio_storage import validate_capture_object_key
from app.pipeline import validate_identifier

logger = logging.getLogger(__name__)

DEFAULT_MQTT_TOPIC_PASSAGES = "smartroad/passages"
DEFAULT_REDIS_STREAM_KEY = "smartroad:passages"
DEFAULT_REDIS_STREAM_MAXLEN = 10_000
DEFAULT_MQTT_CLIENT_ID = "smartroad-ai-worker-bridge"
MAX_MQTT_PAYLOAD_BYTES = 64 * 1024
SAFE_STREAM_KEY_PATTERN = re.compile(r"^[A-Za-z0-9:._-]{1,128}$")

_MAX_IMAGE_PATH_LENGTH = 255
_DEFAULT_SOCKET_TIMEOUT_SECONDS = 5.0
_MQTT_KEEPALIVE_SECONDS = 30
_MQTT_RECONNECT_MIN_DELAY_SECONDS = 1
_MQTT_RECONNECT_MAX_DELAY_SECONDS = 15


class InvalidPassageMessageError(ValueError):
    """Raised when an MQTT passage message fails schema or security validation."""


class BridgePublishError(RuntimeError):
    """Raised when publishing a validated passage message to Redis Streams fails."""


@dataclass(frozen=True)
class PassageEventMessage:
    """Validated vehicle passage event bridged from MQTT to Redis Streams."""

    event_id: str
    camera_id: str
    captured_at: str
    s3_key: str
    sensor_id: str | None = None
    image_path: str | None = None

    def to_stream_fields(self) -> dict[str, str]:
        """Serialize the passage event into flat string fields for Redis XADD."""
        fields: dict[str, str] = {
            "event_id": self.event_id,
            "camera_id": self.camera_id,
            "captured_at": self.captured_at,
            "s3_key": self.s3_key,
        }
        if self.sensor_id is not None:
            fields["sensor_id"] = self.sensor_id
        if self.image_path is not None:
            fields["image_path"] = self.image_path
        return fields


def validate_stream_key(stream_key: str) -> str:
    """Validate a Redis stream key against an explicit safe character whitelist."""
    if not isinstance(stream_key, str):
        raise ValueError("Invalid stream_key: expected a string.")
    normalized = stream_key.strip()
    if not SAFE_STREAM_KEY_PATTERN.match(normalized):
        raise ValueError(
            "Invalid stream_key: expected 1..128 characters matching [A-Za-z0-9:._-]."
        )
    return normalized


def _decode_raw_payload(raw_payload: bytes | str) -> str:
    if isinstance(raw_payload, str):
        encoded = raw_payload.encode("utf-8")
        if len(encoded) == 0:
            raise InvalidPassageMessageError("Empty MQTT passage payload.")
        if len(encoded) > MAX_MQTT_PAYLOAD_BYTES:
            raise InvalidPassageMessageError(
                f"MQTT passage payload exceeds maximum size of {MAX_MQTT_PAYLOAD_BYTES} bytes."
            )
        return raw_payload

    if not isinstance(raw_payload, (bytes, bytearray)):
        raise InvalidPassageMessageError("MQTT passage payload must be bytes or str.")
    if len(raw_payload) == 0:
        raise InvalidPassageMessageError("Empty MQTT passage payload.")
    if len(raw_payload) > MAX_MQTT_PAYLOAD_BYTES:
        raise InvalidPassageMessageError(
            f"MQTT passage payload exceeds maximum size of {MAX_MQTT_PAYLOAD_BYTES} bytes."
        )
    try:
        return bytes(raw_payload).decode("utf-8")
    except UnicodeDecodeError as exc:
        raise InvalidPassageMessageError("MQTT passage payload is not valid UTF-8.") from exc


def _validate_captured_at(raw_value: object) -> str:
    if not isinstance(raw_value, str) or not raw_value.strip():
        raise InvalidPassageMessageError("captured_at must be a non-empty ISO-8601 string.")
    normalized = raw_value.strip()
    try:
        parsed = datetime.fromisoformat(normalized.replace("Z", "+00:00"))
    except ValueError as exc:
        raise InvalidPassageMessageError(
            "captured_at must be a valid ISO-8601 timestamp."
        ) from exc
    if parsed.utcoffset() is None:
        raise InvalidPassageMessageError(
            "captured_at must include an explicit timezone offset."
        )
    return normalized


def _validate_optional_sensor_id(raw_value: object) -> str | None:
    if raw_value is None:
        return None
    if not isinstance(raw_value, str):
        raise InvalidPassageMessageError("sensor_id must be a string when provided.")
    if not raw_value.strip():
        return None
    try:
        return validate_identifier(raw_value, "sensor_id")
    except ValueError as exc:
        raise InvalidPassageMessageError(str(exc)) from exc


def _validate_optional_image_path(raw_value: object) -> str | None:
    if raw_value is None:
        return None
    if not isinstance(raw_value, str):
        raise InvalidPassageMessageError("image_path must be a string when provided.")
    if "\x00" in raw_value:
        raise InvalidPassageMessageError("image_path contains forbidden null byte.")
    normalized = raw_value.strip()
    if not normalized:
        return None
    if len(normalized) > _MAX_IMAGE_PATH_LENGTH:
        raise InvalidPassageMessageError(
            f"image_path exceeds maximum length of {_MAX_IMAGE_PATH_LENGTH} characters."
        )
    return normalized


def parse_passage_message(raw_payload: bytes | str) -> PassageEventMessage:
    """Parse and strictly validate a raw MQTT JSON passage event payload."""
    decoded = _decode_raw_payload(raw_payload)
    try:
        parsed = json.loads(decoded)
    except json.JSONDecodeError as exc:
        raise InvalidPassageMessageError("MQTT passage payload is not valid JSON.") from exc

    if not isinstance(parsed, Mapping):
        raise InvalidPassageMessageError("MQTT passage payload must be a JSON object.")

    try:
        event_id = validate_identifier(parsed.get("event_id", ""), "event_id")
        camera_id = validate_identifier(parsed.get("camera_id", ""), "camera_id")
        s3_key = validate_capture_object_key(parsed.get("s3_key", ""))
    except ValueError as exc:
        raise InvalidPassageMessageError(str(exc)) from exc

    captured_at = _validate_captured_at(parsed.get("captured_at"))
    sensor_id = _validate_optional_sensor_id(parsed.get("sensor_id"))
    image_path = _validate_optional_image_path(parsed.get("image_path"))

    return PassageEventMessage(
        event_id=event_id,
        camera_id=camera_id,
        captured_at=captured_at,
        s3_key=s3_key,
        sensor_id=sensor_id,
        image_path=image_path,
    )


class RedisStreamPublisherPort(Protocol):
    """Port interface for publishing validated passage events to Redis Streams."""

    def publish_passage(self, event: PassageEventMessage) -> str:
        """Append a passage event to the stream and return the Redis entry ID."""
        ...


class RedisStreamPublisher:
    """Redis Streams publisher with lazy SDK import, explicit timeouts and secret-safe repr."""

    def __init__(
        self,
        redis_url: str,
        stream_key: str = DEFAULT_REDIS_STREAM_KEY,
        maxlen: int = DEFAULT_REDIS_STREAM_MAXLEN,
        client: object | None = None,
        socket_timeout_seconds: float = _DEFAULT_SOCKET_TIMEOUT_SECONDS,
    ) -> None:
        if isinstance(maxlen, bool) or not isinstance(maxlen, int) or maxlen <= 0:
            raise ValueError("maxlen must be an integer strictly greater than 0.")
        if (
            isinstance(socket_timeout_seconds, bool)
            or not math.isfinite(socket_timeout_seconds)
            or socket_timeout_seconds <= 0
        ):
            raise ValueError(
                "socket_timeout_seconds must be a finite number strictly greater than 0."
            )
        if not isinstance(redis_url, str):
            raise ValueError("redis_url must be a string.")

        self._redis_url = redis_url.strip()
        if client is None and not self._redis_url:
            raise ValueError("redis_url cannot be empty when no Redis client is provided.")

        self._stream_key = validate_stream_key(stream_key)
        self._maxlen = maxlen
        self._client = client
        self._socket_timeout_seconds = float(socket_timeout_seconds)

    def __repr__(self) -> str:
        configured = self._client is not None or bool(self._redis_url)
        return (
            f"RedisStreamPublisher(stream_key={self._stream_key!r}, "
            f"maxlen={self._maxlen!r}, configured={configured!r})"
        )

    def _get_client(self) -> object:
        if self._client is not None:
            return self._client
        try:
            import redis
        except ImportError as exc:
            raise BridgePublishError("Redis client library is not installed.") from exc

        self._client = redis.Redis.from_url(
            self._redis_url,
            decode_responses=True,
            socket_connect_timeout=min(5.0, self._socket_timeout_seconds),
            socket_timeout=self._socket_timeout_seconds,
        )
        return self._client

    def publish_passage(self, event: PassageEventMessage) -> str:
        if not isinstance(event, PassageEventMessage):
            raise ValueError("event must be a PassageEventMessage instance.")

        client = self._get_client()
        try:
            entry_id = client.xadd(
                self._stream_key,
                event.to_stream_fields(),
                maxlen=self._maxlen,
                approximate=True,
            )
        except BridgePublishError:
            raise
        except Exception as exc:
            raise BridgePublishError(
                f"Failed to publish passage event '{event.event_id}' to Redis stream '{self._stream_key}'."
            ) from exc

        if isinstance(entry_id, bytes):
            return entry_id.decode("utf-8", errors="replace")
        return str(entry_id)


def _is_connect_failure(reason_code: object) -> bool:
    is_failure = getattr(reason_code, "is_failure", None)
    if isinstance(is_failure, bool):
        return is_failure
    if isinstance(reason_code, int):
        return reason_code != 0
    return False


class MqttToRedisBridge:
    """Subscribes to MQTT passage events and forwards validated entries to Redis Streams."""

    def __init__(
        self,
        broker_host: str,
        broker_port: int,
        topic: str,
        publisher: RedisStreamPublisherPort,
        *,
        client_id: str = DEFAULT_MQTT_CLIENT_ID,
        mqtt_client: object | None = None,
    ) -> None:
        if not isinstance(broker_host, str) or not broker_host.strip():
            raise ValueError("broker_host must be a non-empty string.")
        if (
            isinstance(broker_port, bool)
            or not isinstance(broker_port, int)
            or not (1 <= broker_port <= 65535)
        ):
            raise ValueError("broker_port must be an integer between 1 and 65535.")
        if not isinstance(topic, str) or not topic.strip():
            raise ValueError("topic must be a non-empty string.")
        if not isinstance(client_id, str) or not client_id.strip():
            raise ValueError("client_id must be a non-empty string.")

        self._broker_host = broker_host.strip()
        self._broker_port = broker_port
        self._topic = topic.strip()
        self._publisher = publisher
        self._client_id = client_id.strip()
        self._mqtt_client = mqtt_client
        self._lock = threading.Lock()
        self._running = False

    def __repr__(self) -> str:
        return (
            f"MqttToRedisBridge(broker_host={self._broker_host!r}, "
            f"broker_port={self._broker_port!r}, topic={self._topic!r}, "
            f"client_id={self._client_id!r}, running={self._running!r})"
        )

    @property
    def is_running(self) -> bool:
        return self._running

    def handle_raw_payload(self, raw_payload: bytes | str) -> str | None:
        """Validate a raw MQTT payload and publish it to Redis Streams without raising."""
        try:
            event = parse_passage_message(raw_payload)
        except InvalidPassageMessageError as exc:
            logger.warning("Ignoring invalid MQTT passage message: %s", exc)
            return None

        try:
            return self._publisher.publish_passage(event)
        except BridgePublishError as exc:
            logger.error(
                "Failed to publish passage event '%s' to Redis Streams: %s",
                event.event_id,
                exc,
            )
            return None
        except Exception:  # pragma: no cover - defensive guard for MQTT callback loop
            logger.exception(
                "Unexpected error while publishing passage event '%s' to Redis Streams.",
                event.event_id,
            )
            return None

    def _on_connect(
        self,
        client: object,
        userdata: object,
        flags: object,
        reason_code: object,
        properties: object = None,
    ) -> None:
        del userdata, flags, properties
        if _is_connect_failure(reason_code):
            logger.error("MQTT bridge connection refused (reason_code=%s).", reason_code)
            return
        client.subscribe(self._topic, qos=1)
        logger.info("MQTT bridge subscribed to topic '%s' (QoS 1).", self._topic)

    def _on_message(self, client: object, userdata: object, message: object) -> None:
        del client, userdata
        payload = getattr(message, "payload", b"")
        self.handle_raw_payload(payload)

    def _get_or_create_client(self) -> object:
        if self._mqtt_client is not None:
            return self._mqtt_client

        try:
            import paho.mqtt.client as mqtt
        except ImportError as exc:
            raise RuntimeError("paho-mqtt library is not installed.") from exc

        self._mqtt_client = mqtt.Client(
            callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
            client_id=self._client_id,
            clean_session=False,
        )
        return self._mqtt_client

    def start(self) -> None:
        """Start the MQTT client background network loop (idempotent)."""
        with self._lock:
            if self._running:
                return
            client = self._get_or_create_client()
            client.on_connect = self._on_connect
            client.on_message = self._on_message
            reconnect_delay_set = getattr(client, "reconnect_delay_set", None)
            if callable(reconnect_delay_set):
                reconnect_delay_set(
                    _MQTT_RECONNECT_MIN_DELAY_SECONDS,
                    _MQTT_RECONNECT_MAX_DELAY_SECONDS,
                )
            client.connect_async(
                self._broker_host,
                self._broker_port,
                keepalive=_MQTT_KEEPALIVE_SECONDS,
            )
            client.loop_start()
            self._running = True

    def stop(self, timeout: float = 5.0) -> None:
        """Stop the MQTT bridge cleanly and idempotently."""
        del timeout
        with self._lock:
            if not self._running:
                return
            client = self._mqtt_client
            self._running = False

        if client is None:
            return
        try:
            client.disconnect()
        except Exception as exc:  # pragma: no cover - defensive cleanup
            logger.debug("Error while disconnecting MQTT bridge client: %s", exc)
        try:
            client.loop_stop()
        except Exception as exc:  # pragma: no cover - defensive cleanup
            logger.debug("Error while stopping MQTT bridge loop: %s", exc)
