"""Receive simulated camera captures, store them in MinIO/SQLite, and announce via MQTT."""

from __future__ import annotations

import asyncio
import io
import json
import logging
import os
import sqlite3
from collections.abc import Callable
from contextlib import asynccontextmanager, closing
from datetime import datetime
from threading import Event, Thread
from typing import Annotated, Any

from PIL import Image, UnidentifiedImageError

try:
    from fastapi import FastAPI, Header, HTTPException, Path as FastApiPath, Request, Response
except ImportError:  # pragma: no cover - allows importing non-FastAPI helpers on minimal hosts
    FastAPI = None  # type: ignore[assignment,misc]
    Header = None  # type: ignore[assignment]
    HTTPException = RuntimeError  # type: ignore[assignment,misc]
    FastApiPath = None  # type: ignore[assignment]
    Request = Any  # type: ignore[assignment,misc]
    Response = Any  # type: ignore[assignment,misc]

try:
    from storage import (
        CaptureObjectStoragePort,
        IoTMinioStorage,
        IoTStorageError,
    )
except ImportError:
    from iot.storage import (
        CaptureObjectStoragePort,
        IoTMinioStorage,
        IoTStorageError,
    )

logger = logging.getLogger(__name__)

DEFAULT_DB_PATH = "passages.sqlite"
DEFAULT_MQTT_HOST = "127.0.0.1"
DEFAULT_MQTT_PORT = 1883
DEFAULT_MQTT_TOPIC = "smartroad/passages"
DEFAULT_MAX_BYTES = 5 * 1024 * 1024
JPEG_MAGIC_PREFIX = b"\xff\xd8\xff"
MAX_IMAGE_PIXELS = 16_777_216
SQLITE_BUSY_TIMEOUT_MS = 5000
IDENTIFIER_REGEX = r"^[A-Za-z0-9_-]{1,64}$"

MqttPublishFn = Callable[[str, str, str, int], None]


def _parse_mqtt_port(raw_port: str | None) -> int:
    """Parse an MQTT port string into a valid TCP port number."""
    if not raw_port:
        return DEFAULT_MQTT_PORT
    port = int(raw_port.strip())
    if port <= 0 or port > 65535:
        raise ValueError("MQTT_PORT must be between 1 and 65535")
    return port


def _default_mqtt_publish(topic: str, payload: str, host: str, port: int) -> None:
    """Publish a single MQTT message using QoS 1 with lazy paho-mqtt import."""
    from paho.mqtt import client as mqtt
    from paho.mqtt.publish import single

    single(
        topic,
        payload,
        qos=1,
        hostname=host,
        port=port,
        protocol=mqtt.MQTTv311,
    )


def _connect_db(db_path: str) -> sqlite3.Connection:
    """Open a SQLite connection configured with a busy timeout."""
    conn = sqlite3.connect(db_path)
    conn.execute(f"PRAGMA busy_timeout={SQLITE_BUSY_TIMEOUT_MS}")
    return conn


def init_database(db_path: str) -> None:
    """Initialize SQLite schema in WAL mode and migrate legacy tables."""
    with closing(_connect_db(db_path)) as db, db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute(
            """CREATE TABLE IF NOT EXISTS passages(
                id TEXT PRIMARY KEY,
                metadata TEXT NOT NULL,
                jpeg BLOB NOT NULL,
                s3_key TEXT,
                sent INTEGER NOT NULL DEFAULT 0
            )"""
        )
        columns = {
            row[1]
            for row in db.execute("PRAGMA table_info(passages)").fetchall()
        }
        if "s3_key" not in columns:
            db.execute("ALTER TABLE passages ADD COLUMN s3_key TEXT")


def _is_same_passage(
    existing_event: dict[str, object],
    existing_jpeg: bytes,
    candidate_event: dict[str, object],
    candidate_jpeg: bytes,
) -> bool:
    """Compare stored passage payload and identifying metadata for idempotency."""
    if existing_jpeg != candidate_jpeg:
        return False
    existing_identity = (
        existing_event.get("camera_id"),
        existing_event.get("sensor_id"),
        existing_event.get("captured_at"),
    )
    candidate_identity = (
        candidate_event.get("camera_id"),
        candidate_event.get("sensor_id"),
        candidate_event.get("captured_at"),
    )
    return existing_identity == candidate_identity


def _find_existing_passage(
    db_path: str,
    event_id: str,
) -> tuple[dict[str, object], bytes, str | None] | None:
    """Look up an existing passage by event_id."""
    with closing(_connect_db(db_path)) as db:
        row = db.execute(
            "SELECT metadata, jpeg, s3_key FROM passages WHERE id=?",
            (event_id,),
        ).fetchone()
    if row is None:
        return None
    metadata_str, jpeg_bytes, s3_key = row
    event_dict: dict[str, object] = json.loads(metadata_str)
    event_dict.setdefault("s3_key", s3_key)
    return event_dict, bytes(jpeg_bytes), s3_key


def _persist_passage(
    db_path: str,
    event: dict[str, object],
    jpeg: bytes,
    s3_key: str | None,
) -> tuple[bool, dict[str, object]]:
    """Persist a passage under BEGIN IMMEDIATE, enforcing idempotency and conflict checks."""
    event_id = str(event["event_id"])
    serialized = json.dumps(event)
    with closing(_connect_db(db_path)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            "SELECT metadata, jpeg, s3_key FROM passages WHERE id=?",
            (event_id,),
        ).fetchone()
        if row is not None:
            existing_event: dict[str, object] = json.loads(row[0])
            existing_jpeg = bytes(row[1])
            existing_s3_key: str | None = row[2]
            if not _is_same_passage(existing_event, existing_jpeg, event, jpeg):
                return False, existing_event
            if existing_s3_key is None and s3_key is not None:
                db.execute(
                    "UPDATE passages SET metadata=?, s3_key=? WHERE id=?",
                    (serialized, s3_key, event_id),
                )
                return True, event
            existing_event.setdefault("s3_key", existing_s3_key)
            return True, existing_event

        db.execute(
            "INSERT INTO passages(id, metadata, jpeg, s3_key) VALUES(?, ?, ?, ?)",
            (event_id, serialized, jpeg, s3_key),
        )
        return True, event


def _validate_jpeg_payload(payload: bytes) -> None:
    """Validate JPEG magic bytes, pixel dimensions, and image integrity."""
    if not payload or not payload.startswith(JPEG_MAGIC_PREFIX):
        raise HTTPException(status_code=422, detail="invalid jpeg")
    try:
        with Image.open(io.BytesIO(payload), formats=("JPEG",)) as image:
            width, height = image.size
            if width <= 0 or height <= 0 or width * height > MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail="image dimensions too large")
            image.verify()
    except Image.DecompressionBombError:
        raise HTTPException(status_code=413, detail="image dimensions too large") from None
    except (OSError, UnidentifiedImageError):
        raise HTTPException(status_code=422, detail="invalid jpeg") from None


async def _read_bounded_body(request: Request, max_bytes: int) -> bytes:
    """Read the request body stream up to max_bytes, raising 413 if exceeded."""
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > max_bytes:
            raise HTTPException(status_code=413, detail="Capture too large")
        data.extend(chunk)
    return bytes(data)


def publish_next_pending(
    db_path: str | None = None,
    mqtt_host: str | None = None,
    mqtt_port: int | None = None,
    mqtt_topic: str | None = None,
    mqtt_publish_fn: MqttPublishFn | None = None,
) -> bool:
    """Publish the oldest unsent passage over MQTT and mark it as sent on success."""
    resolved_db_path = db_path or os.getenv("SMARTROAD_DB", DEFAULT_DB_PATH)
    resolved_host = mqtt_host or os.getenv("MQTT_HOST", DEFAULT_MQTT_HOST)
    resolved_port = (
        mqtt_port if mqtt_port is not None else _parse_mqtt_port(os.getenv("MQTT_PORT"))
    )
    resolved_topic = mqtt_topic or os.getenv("MQTT_TOPIC_PASSAGES", DEFAULT_MQTT_TOPIC)
    publish_fn = mqtt_publish_fn or _default_mqtt_publish

    try:
        with closing(_connect_db(resolved_db_path)) as db:
            row = db.execute(
                "SELECT id, metadata FROM passages WHERE sent=0 ORDER BY rowid LIMIT 1"
            ).fetchone()
            if row is None:
                return False
            event_id, metadata = row
            publish_fn(resolved_topic, metadata, resolved_host, resolved_port)
            with db:
                db.execute("UPDATE passages SET sent=1 WHERE id=?", (event_id,))
            return True
    except Exception as exc:
        logger.warning("MQTT publication pending: %s", type(exc).__name__)
        return False


def publish_pending(
    stop: Event,
    db_path: str | None = None,
    mqtt_host: str | None = None,
    mqtt_port: int | None = None,
    mqtt_topic: str | None = None,
    mqtt_publish_fn: MqttPublishFn | None = None,
    poll_interval_seconds: float = 1.0,
) -> None:
    """Continuously publish pending passages over MQTT until stop is signaled."""
    while not stop.is_set():
        published = publish_next_pending(
            db_path=db_path,
            mqtt_host=mqtt_host,
            mqtt_port=mqtt_port,
            mqtt_topic=mqtt_topic,
            mqtt_publish_fn=mqtt_publish_fn,
        )
        if published:
            continue
        stop.wait(poll_interval_seconds)


def _list_latest_passages(db_path: str) -> list[dict[str, object]]:
    """Fetch the 50 most recent passages with storage key and MQTT publication status."""
    with closing(_connect_db(db_path)) as db:
        rows = db.execute(
            "SELECT metadata, s3_key, sent FROM passages ORDER BY rowid DESC LIMIT 50"
        ).fetchall()
    passages: list[dict[str, object]] = []
    for meta, s3_key, sent in rows:
        item: dict[str, object] = json.loads(meta)
        item["s3_key"] = s3_key if s3_key is not None else item.get("s3_key")
        item["mqtt_published"] = bool(sent)
        passages.append(item)
    return passages


def _get_passage_image(db_path: str, event_id: str) -> bytes | None:
    """Fetch stored JPEG bytes for a given event_id."""
    with closing(_connect_db(db_path)) as db:
        row = db.execute("SELECT jpeg FROM passages WHERE id=?", (event_id,)).fetchone()
    return bytes(row[0]) if row is not None else None


def create_app(
    db_path: str | None = None,
    storage: CaptureObjectStoragePort | None = None,
    mqtt_host: str | None = None,
    mqtt_port: int | None = None,
    mqtt_topic: str | None = None,
    mqtt_publish_fn: MqttPublishFn | None = None,
    start_publisher_thread: bool = True,
    max_upload_bytes: int = DEFAULT_MAX_BYTES,
) -> FastAPI:
    """Create and configure the FastAPI IoT capture receiver application."""
    if FastAPI is None:
        raise RuntimeError("FastAPI is required to instantiate the IoT receiver app")
    if (
        isinstance(max_upload_bytes, bool)
        or not isinstance(max_upload_bytes, int)
        or max_upload_bytes <= 0
    ):
        raise ValueError("max_upload_bytes must be a positive integer")

    resolved_db_path = db_path or os.getenv("SMARTROAD_DB", DEFAULT_DB_PATH)
    resolved_storage: CaptureObjectStoragePort = (
        storage if storage is not None else IoTMinioStorage.from_env()
    )
    resolved_mqtt_host = mqtt_host or os.getenv("MQTT_HOST", DEFAULT_MQTT_HOST)
    resolved_mqtt_port = (
        mqtt_port if mqtt_port is not None else _parse_mqtt_port(os.getenv("MQTT_PORT"))
    )
    resolved_mqtt_topic = mqtt_topic or os.getenv("MQTT_TOPIC_PASSAGES", DEFAULT_MQTT_TOPIC)
    resolved_publish_fn = mqtt_publish_fn or _default_mqtt_publish

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        init_database(resolved_db_path)
        if not start_publisher_thread:
            yield
            return
        stop = Event()
        worker = Thread(
            target=publish_pending,
            kwargs={
                "stop": stop,
                "db_path": resolved_db_path,
                "mqtt_host": resolved_mqtt_host,
                "mqtt_port": resolved_mqtt_port,
                "mqtt_topic": resolved_mqtt_topic,
                "mqtt_publish_fn": resolved_publish_fn,
            },
            daemon=True,
        )
        worker.start()
        try:
            yield
        finally:
            stop.set()
            worker.join(timeout=2)

    application = FastAPI(lifespan=lifespan)

    @application.get("/health")
    def health() -> dict[str, object]:
        return {
            "status": "ok",
            "service": "iot-receiver",
            "minio_configured": resolved_storage.is_configured,
        }

    @application.post("/api/v1/detect", status_code=202)
    async def accept(
        request: Request,
        x_event_id: Annotated[str, Header(pattern=IDENTIFIER_REGEX)],
        x_camera_id: Annotated[str, Header(pattern=IDENTIFIER_REGEX)],
        x_sensor_id: Annotated[str, Header(pattern=IDENTIFIER_REGEX)],
        x_captured_at: Annotated[datetime, Header()],
    ) -> dict[str, object]:
        content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
        if content_type != "image/jpeg":
            raise HTTPException(status_code=415, detail="Expected image/jpeg")
        if x_captured_at.utcoffset() is None:
            raise HTTPException(status_code=422, detail="Timestamp requires a timezone")

        payload = await _read_bounded_body(request, max_upload_bytes)
        _validate_jpeg_payload(payload)

        base_event: dict[str, object] = {
            "event_id": x_event_id,
            "camera_id": x_camera_id,
            "sensor_id": x_sensor_id,
            "captured_at": x_captured_at.isoformat(),
            "image_path": f"/api/v1/passages/{x_event_id}/image",
        }

        existing = await asyncio.to_thread(_find_existing_passage, resolved_db_path, x_event_id)
        if existing is not None:
            existing_event, existing_jpeg, existing_s3_key = existing
            if not _is_same_passage(existing_event, existing_jpeg, base_event, payload):
                raise HTTPException(
                    status_code=409,
                    detail="Event ID already used for another capture",
                )
            if not resolved_storage.is_configured or existing_s3_key is not None:
                return existing_event

        s3_key: str | None = None
        if resolved_storage.is_configured:
            try:
                s3_key = await asyncio.to_thread(
                    resolved_storage.upload_capture,
                    x_camera_id,
                    x_event_id,
                    payload,
                )
            except IoTStorageError as exc:
                logger.warning("Capture upload failed for event %s: %s", x_event_id, exc)
                raise HTTPException(
                    status_code=503,
                    detail="Capture storage unavailable",
                ) from None

        event = {**base_event, "s3_key": s3_key}
        accepted, stored_event = await asyncio.to_thread(
            _persist_passage,
            resolved_db_path,
            event,
            payload,
            s3_key,
        )
        if not accepted:
            raise HTTPException(
                status_code=409,
                detail="Event ID already used for another capture",
            )
        return stored_event

    @application.get("/api/v1/passages")
    def latest() -> list[dict[str, object]]:
        return _list_latest_passages(resolved_db_path)

    @application.get("/api/v1/passages/{event_id}/image")
    def get_image(
        event_id: Annotated[str, FastApiPath(pattern=IDENTIFIER_REGEX)],
    ) -> Response:
        jpeg = _get_passage_image(resolved_db_path, event_id)
        if jpeg is None:
            raise HTTPException(status_code=404, detail="Unknown event")
        return Response(jpeg, media_type="image/jpeg")

    return application


app = create_app() if FastAPI is not None else None
