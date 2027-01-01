"""Redis Streams consumer-group worker orchestrating MinIO download, AI inference and backend ingestion."""

from __future__ import annotations

from collections.abc import Collection, Mapping
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait
from dataclasses import dataclass
from datetime import datetime, timezone
import logging
import math
import threading
from typing import Protocol

from app.backend_client import AuthenticationError, BackendClientError
from app.minio_storage import (
    CaptureStorageError,
    CaptureStoragePort,
    validate_capture_object_key,
)
from app.mqtt_redis_bridge import validate_stream_key
from app.pipeline import (
    BackendNotConfiguredError,
    InferencePipeline,
    InvalidJpegError,
    validate_identifier,
)

logger = logging.getLogger(__name__)

DEFAULT_STREAM_KEY = "smartroad:passages"
DEFAULT_CONSUMER_GROUP = "ai-workers"
DEFAULT_CONSUMER_NAME = "ai-worker-1"
DEFAULT_CLAIM_MIN_IDLE_MS = 30_000
DEFAULT_MAX_DELIVERY_ATTEMPTS = 5
DEFAULT_BATCH_SIZE = 10
DEFAULT_BLOCK_MS = 1000
DEFAULT_MAX_UPLOAD_BYTES = 5 * 1024 * 1024
DEFAULT_PARALLELISM = 4

_DEFAULT_SOCKET_TIMEOUT_SECONDS = 5.0
_BLOCK_TIMEOUT_MARGIN_SECONDS = 3.0
_DLQ_MAXLEN = 10_000
_DLQ_MAX_FIELD_LENGTH = 500
_ERROR_LOOP_SLEEP_SECONDS = 0.5
_PERMANENT_BACKEND_STATUS_CODES = frozenset({400, 409, 422})
_SENSITIVE_FIELD_MARKERS = ("secret", "token", "password", "authorization", "credential")

_OUTCOME_ACKED = "acked"
_OUTCOME_DEAD_LETTERED = "dead_lettered"
_OUTCOME_FAILED = "failed"


@dataclass(frozen=True)
class StreamEntry:
    """Single Redis Streams entry with decoded string fields."""

    entry_id: str
    fields: dict[str, str]


@dataclass
class WorkerBatchStats:
    """Execution statistics for a single worker poll/reclaim cycle."""

    processed: int = 0
    acked: int = 0
    failed: int = 0
    dead_lettered: int = 0
    reclaimed: int = 0


class RedisStreamConsumerPort(Protocol):
    """Port interface isolating Redis Streams consumer-group operations."""

    def ensure_group(self, stream_key: str, group_name: str) -> None:
        ...

    def read_new(
        self,
        stream_key: str,
        group_name: str,
        consumer_name: str,
        *,
        count: int,
        block_ms: int,
    ) -> list[StreamEntry]:
        ...

    def autoclaim_stale(
        self,
        stream_key: str,
        group_name: str,
        consumer_name: str,
        *,
        min_idle_ms: int,
        count: int,
        exclude_entry_ids: Collection[str] = (),
    ) -> list[StreamEntry]:
        ...

    def ack(self, stream_key: str, group_name: str, entry_id: str) -> None:
        ...

    def delivery_count(self, stream_key: str, group_name: str, entry_id: str) -> int:
        ...

    def move_to_dead_letter(
        self,
        dlq_stream_key: str,
        entry: StreamEntry,
        reason: str,
    ) -> str:
        ...


def _decode_str(value: object) -> str:
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    return str(value)


def _normalize_stream_fields(raw_fields: Mapping[object, object]) -> dict[str, str]:
    return {_decode_str(k): _decode_str(v) for k, v in raw_fields.items()}


def _truncate_field(value: str, max_length: int = _DLQ_MAX_FIELD_LENGTH) -> str:
    if len(value) <= max_length:
        return value
    return value[:max_length]


def _validate_iso_timestamp(raw_value: object) -> str:
    if not isinstance(raw_value, str) or not raw_value.strip():
        raise ValueError("captured_at must be a non-empty ISO-8601 string.")
    normalized = raw_value.strip()
    try:
        parsed = datetime.fromisoformat(normalized.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError("captured_at must be a valid ISO-8601 timestamp.") from exc
    if parsed.utcoffset() is None:
        raise ValueError("captured_at must include an explicit timezone offset.")
    return normalized


def _validate_positive_int(value: int, field_name: str, *, minimum: int = 1) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < minimum:
        raise ValueError(f"{field_name} must be an integer >= {minimum}.")
    return value


class RedisStreamConsumer:
    """Redis Streams consumer-group adapter with lazy SDK import and secret-safe repr."""

    def __init__(
        self,
        redis_url: str,
        client: object | None = None,
        socket_timeout_seconds: float = _DEFAULT_SOCKET_TIMEOUT_SECONDS,
    ) -> None:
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

        self._client = client
        self._client_injected = client is not None
        self._socket_timeout_seconds = max(
            float(socket_timeout_seconds),
            (DEFAULT_BLOCK_MS / 1000.0) + _BLOCK_TIMEOUT_MARGIN_SECONDS,
        )

    def __repr__(self) -> str:
        configured = self._client is not None or bool(self._redis_url)
        return (
            f"RedisStreamConsumer(socket_timeout_seconds={self._socket_timeout_seconds!r}, "
            f"configured={configured!r})"
        )

    def _get_client(self, *, min_socket_timeout: float | None = None) -> object:
        if self._client_injected:
            return self._client

        required_timeout = self._socket_timeout_seconds
        if min_socket_timeout is not None and min_socket_timeout > required_timeout:
            required_timeout = min_socket_timeout

        if self._client is not None and required_timeout <= self._socket_timeout_seconds:
            return self._client

        try:
            import redis
        except ImportError as exc:
            raise RuntimeError("Redis client library is not installed.") from exc

        self._socket_timeout_seconds = required_timeout
        self._client = redis.Redis.from_url(
            self._redis_url,
            decode_responses=True,
            socket_connect_timeout=min(5.0, required_timeout),
            socket_timeout=required_timeout,
        )
        return self._client

    def ensure_group(self, stream_key: str, group_name: str) -> None:
        client = self._get_client()
        try:
            client.xgroup_create(stream_key, group_name, id="0-0", mkstream=True)
        except Exception as exc:
            if "BUSYGROUP" in str(exc):
                return
            raise

    def read_new(
        self,
        stream_key: str,
        group_name: str,
        consumer_name: str,
        *,
        count: int,
        block_ms: int,
    ) -> list[StreamEntry]:
        min_timeout = (max(0, block_ms) / 1000.0) + _BLOCK_TIMEOUT_MARGIN_SECONDS
        client = self._get_client(min_socket_timeout=min_timeout)
        raw_response = client.xreadgroup(
            group_name,
            consumer_name,
            {stream_key: ">"},
            count=count,
            block=block_ms,
        )
        if not raw_response:
            return []

        entries: list[StreamEntry] = []
        for _stream_name, stream_messages in raw_response:
            for raw_entry_id, raw_fields in stream_messages:
                if not isinstance(raw_fields, Mapping):
                    continue
                entries.append(
                    StreamEntry(
                        entry_id=_decode_str(raw_entry_id),
                        fields=_normalize_stream_fields(raw_fields),
                    )
                )
        return entries

    def autoclaim_stale(
        self,
        stream_key: str,
        group_name: str,
        consumer_name: str,
        *,
        min_idle_ms: int,
        count: int,
        exclude_entry_ids: Collection[str] = (),
    ) -> list[StreamEntry]:
        client = self._get_client()
        if exclude_entry_ids:
            # XAUTOCLAIM increments delivery counts even for entries discarded locally.
            pending = client.xpending_range(
                stream_key, group_name, "-", "+", count + len(exclude_entry_ids),
                idle=min_idle_ms,
            )
            claim_ids = [
                message_id
                for pending_entry in pending
                if (message_id := _decode_str(pending_entry["message_id"])) not in exclude_entry_ids
            ][:count]
            if not claim_ids:
                return []
            raw_messages = client.xclaim(
                stream_key, group_name, consumer_name, min_idle_ms, claim_ids
            )
        else:
            response = client.xautoclaim(
                stream_key, group_name, consumer_name, min_idle_ms, start_id="0-0", count=count
            )
            raw_messages = response[1] if response and len(response) >= 2 else []

        entries: list[StreamEntry] = []
        for item in raw_messages or []:
            if not isinstance(item, (tuple, list)) or len(item) < 2:
                continue
            raw_entry_id, raw_fields = item[0], item[1]
            if raw_fields is None or not isinstance(raw_fields, Mapping):
                continue
            entries.append(
                StreamEntry(
                    entry_id=_decode_str(raw_entry_id),
                    fields=_normalize_stream_fields(raw_fields),
                )
            )
        return entries

    def ack(self, stream_key: str, group_name: str, entry_id: str) -> None:
        client = self._get_client()
        client.xack(stream_key, group_name, entry_id)

    def delivery_count(self, stream_key: str, group_name: str, entry_id: str) -> int:
        client = self._get_client()
        pending = client.xpending_range(
            stream_key,
            group_name,
            min=entry_id,
            max=entry_id,
            count=1,
        )
        if not pending:
            return 1

        first = pending[0]
        if isinstance(first, Mapping):
            raw_count = first.get("times_delivered", 1)
            return max(1, int(raw_count))
        if isinstance(first, (tuple, list)) and len(first) >= 4:
            return max(1, int(first[3]))
        return 1

    def move_to_dead_letter(
        self,
        dlq_stream_key: str,
        entry: StreamEntry,
        reason: str,
    ) -> str:
        client = self._get_client()
        payload: dict[str, str] = {
            "original_entry_id": _truncate_field(entry.entry_id),
            "reason": _truncate_field(reason),
            "dead_lettered_at": datetime.now(timezone.utc)
            .isoformat()
            .replace("+00:00", "Z"),
        }
        for key, value in entry.fields.items():
            key_lower = key.lower()
            if any(marker in key_lower for marker in _SENSITIVE_FIELD_MARKERS):
                continue
            safe_key = _truncate_field(key, 64)
            if safe_key in payload:
                continue
            payload[safe_key] = _truncate_field(value)

        dlq_entry_id = client.xadd(
            dlq_stream_key,
            payload,
            maxlen=_DLQ_MAXLEN,
            approximate=True,
        )
        return _decode_str(dlq_entry_id)


def _is_permanent_backend_error(exc: BackendClientError) -> bool:
    return exc.status_code in _PERMANENT_BACKEND_STATUS_CODES


class IngestionWorker:
    """Background worker consuming passage events from Redis Streams into the AI pipeline."""

    def __init__(
        self,
        consumer: RedisStreamConsumerPort,
        storage: CaptureStoragePort,
        pipeline: InferencePipeline,
        *,
        stream_key: str = DEFAULT_STREAM_KEY,
        group_name: str = DEFAULT_CONSUMER_GROUP,
        consumer_name: str = DEFAULT_CONSUMER_NAME,
        claim_min_idle_ms: int = DEFAULT_CLAIM_MIN_IDLE_MS,
        max_upload_bytes: int = DEFAULT_MAX_UPLOAD_BYTES,
        max_delivery_attempts: int = DEFAULT_MAX_DELIVERY_ATTEMPTS,
        batch_size: int = DEFAULT_BATCH_SIZE,
        block_ms: int = DEFAULT_BLOCK_MS,
        dlq_stream_key: str | None = None,
        inference_lock: threading.Lock | None = None,
        parallelism: int = DEFAULT_PARALLELISM,
    ) -> None:
        if not isinstance(group_name, str) or not group_name.strip():
            raise ValueError("group_name must be a non-empty string.")
        if not isinstance(consumer_name, str) or not consumer_name.strip():
            raise ValueError("consumer_name must be a non-empty string.")

        self._consumer = consumer
        self._storage = storage
        self._pipeline = pipeline
        self._stream_key = validate_stream_key(stream_key)
        self._group_name = group_name.strip()
        self._consumer_name = consumer_name.strip()
        self._claim_min_idle_ms = _validate_positive_int(
            claim_min_idle_ms, "claim_min_idle_ms", minimum=0
        )
        self._max_upload_bytes = _validate_positive_int(
            max_upload_bytes, "max_upload_bytes", minimum=1
        )
        self._max_delivery_attempts = _validate_positive_int(
            max_delivery_attempts, "max_delivery_attempts", minimum=1
        )
        self._batch_size = _validate_positive_int(batch_size, "batch_size", minimum=1)
        self._block_ms = _validate_positive_int(block_ms, "block_ms", minimum=0)
        self._parallelism = _validate_positive_int(parallelism, "parallelism")
        resolved_dlq = (
            f"{self._stream_key}:dlq" if dlq_stream_key is None else dlq_stream_key
        )
        self._dlq_stream_key = validate_stream_key(resolved_dlq)
        self._inference_lock = inference_lock

        self._lifecycle_lock = threading.Lock()
        self._stop_event: threading.Event | None = None
        self._thread: threading.Thread | None = None

    def __repr__(self) -> str:
        return (
            f"IngestionWorker(stream_key={self._stream_key!r}, "
            f"group_name={self._group_name!r}, consumer_name={self._consumer_name!r}, "
            f"running={self.is_running!r})"
        )

    @property
    def is_running(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def ensure_ready(self) -> None:
        """Ensure the Redis Streams consumer group exists before reading."""
        self._consumer.ensure_group(self._stream_key, self._group_name)

    def _validate_entry_fields(self, entry: StreamEntry) -> tuple[str, str, str, str]:
        event_id = validate_identifier(entry.fields.get("event_id", ""), "event_id")
        camera_id = validate_identifier(entry.fields.get("camera_id", ""), "camera_id")
        captured_at = _validate_iso_timestamp(entry.fields.get("captured_at"))
        s3_key = validate_capture_object_key(entry.fields.get("s3_key", ""))
        return event_id, camera_id, captured_at, s3_key

    def _dead_letter_and_ack(self, entry: StreamEntry, reason: str) -> str:
        self._consumer.move_to_dead_letter(self._dlq_stream_key, entry, reason)
        self._consumer.ack(self._stream_key, self._group_name, entry.entry_id)
        logger.warning(
            "Dead-lettered stream entry '%s' to '%s': %s",
            entry.entry_id,
            self._dlq_stream_key,
            reason,
        )
        return _OUTCOME_DEAD_LETTERED

    def _handle_transient_failure(self, entry: StreamEntry, reason: str) -> str:
        attempts = self._consumer.delivery_count(
            self._stream_key, self._group_name, entry.entry_id
        )
        if attempts >= self._max_delivery_attempts:
            return self._dead_letter_and_ack(
                entry,
                f"max_attempts_exceeded ({attempts}/{self._max_delivery_attempts}): {reason}",
            )
        logger.warning(
            "Transient failure for stream entry '%s' (attempt %d/%d), leaving in PEL: %s",
            entry.entry_id,
            attempts,
            self._max_delivery_attempts,
            reason,
        )
        return _OUTCOME_FAILED

    def _run_pipeline(
        self,
        *,
        jpeg_bytes: bytes,
        camera_id: str,
        s3_key: str,
        event_id: str,
        captured_at: str,
    ) -> None:
        if self._inference_lock is not None:
            with self._inference_lock:
                self._pipeline.analyze_jpeg(
                    jpeg_bytes=jpeg_bytes,
                    camera_id=camera_id,
                    image_s3_key=s3_key,
                    event_id=event_id,
                    captured_at=captured_at,
                    send_to_backend=True,
                )
            return

        self._pipeline.analyze_jpeg(
            jpeg_bytes=jpeg_bytes,
            camera_id=camera_id,
            image_s3_key=s3_key,
            event_id=event_id,
            captured_at=captured_at,
            send_to_backend=True,
        )

    def _process_entry_outcome(self, entry: StreamEntry) -> str:
        try:
            event_id, camera_id, captured_at, s3_key = self._validate_entry_fields(entry)
        except ValueError as exc:
            return self._dead_letter_and_ack(entry, f"invalid_entry: {exc}")

        try:
            jpeg_bytes = self._storage.download_capture(
                s3_key, max_bytes=self._max_upload_bytes
            )
            self._run_pipeline(
                jpeg_bytes=jpeg_bytes,
                camera_id=camera_id,
                s3_key=s3_key,
                event_id=event_id,
                captured_at=captured_at,
            )
        except (InvalidJpegError, ValueError) as exc:
            return self._dead_letter_and_ack(entry, f"permanent_validation_error: {exc}")
        except BackendClientError as exc:
            if _is_permanent_backend_error(exc):
                return self._dead_letter_and_ack(
                    entry,
                    f"permanent_backend_error (HTTP {exc.status_code}): {exc}",
                )
            return self._handle_transient_failure(entry, f"backend_error: {exc}")
        except (CaptureStorageError, AuthenticationError, BackendNotConfiguredError) as exc:
            return self._handle_transient_failure(entry, f"transient_error: {exc}")
        except Exception as exc:  # pragma: no cover - defensive guard
            logger.exception(
                "Unexpected error while processing stream entry '%s'.",
                entry.entry_id,
            )
            return self._handle_transient_failure(entry, f"unexpected_error: {exc}")

        self._consumer.ack(self._stream_key, self._group_name, entry.entry_id)
        return _OUTCOME_ACKED

    def process_entry(self, entry: StreamEntry) -> bool:
        """Process a single stream entry; return True only when fully processed and acked."""
        return self._process_entry_outcome(entry) == _OUTCOME_ACKED

    def _apply_batch(self, entries: list[StreamEntry], stats: WorkerBatchStats) -> None:
        with ThreadPoolExecutor(max_workers=self._parallelism) as executor:
            for outcome in executor.map(self._process_entry_outcome, entries):
                stats.processed += 1
                if outcome == _OUTCOME_ACKED:
                    stats.acked += 1
                else:
                    stats.failed += 1
                    if outcome == _OUTCOME_DEAD_LETTERED:
                        stats.dead_lettered += 1

    def run_once(self, include_reclaim: bool = True) -> WorkerBatchStats:
        """Run one reclaim (optional) and one read cycle, returning batch statistics."""
        stats = WorkerBatchStats()
        if include_reclaim:
            reclaimed = self._consumer.autoclaim_stale(
                self._stream_key,
                self._group_name,
                self._consumer_name,
                min_idle_ms=self._claim_min_idle_ms,
                count=self._batch_size,
            )
            stats.reclaimed = len(reclaimed)
            self._apply_batch(reclaimed, stats)

        new_entries = self._consumer.read_new(
            self._stream_key,
            self._group_name,
            self._consumer_name,
            count=self._batch_size,
            block_ms=self._block_ms,
        )
        self._apply_batch(new_entries, stats)
        return stats

    def run_forever(self, stop_event: threading.Event) -> None:
        """Continuously consume Redis Streams entries until stop_event is set."""
        in_flight: dict[str, Future[str]] = {}
        group_ready = False
        with ThreadPoolExecutor(max_workers=self._parallelism) as executor:
            while not stop_event.is_set():
                try:
                    if not group_ready:
                        self.ensure_ready()
                        group_ready = True
                    self._poll_into(executor, in_flight)
                except Exception as exc:
                    logger.error("Ingestion worker loop error: %s", exc)
                    stop_event.wait(_ERROR_LOOP_SLEEP_SECONDS)

    def _poll_into(
        self,
        executor: ThreadPoolExecutor,
        in_flight: dict[str, Future[str]],
    ) -> None:
        for entry_id, future in tuple(in_flight.items()):
            if not future.done():
                continue
            del in_flight[entry_id]
            try:
                future.result()
            except Exception:
                logger.exception("Could not finalize stream entry '%s'.", entry_id)

        free_slots = min(self._batch_size, self._parallelism - len(in_flight))
        if free_slots == 0:
            wait(
                in_flight.values(),
                timeout=_ERROR_LOOP_SLEEP_SECONDS,
                return_when=FIRST_COMPLETED,
            )
            return

        reclaimed = self._consumer.autoclaim_stale(
            self._stream_key,
            self._group_name,
            self._consumer_name,
            min_idle_ms=self._claim_min_idle_ms,
            count=free_slots,
            exclude_entry_ids=in_flight.keys(),
        )
        for entry in reclaimed:
            if entry.entry_id not in in_flight:
                in_flight[entry.entry_id] = executor.submit(self._process_entry_outcome, entry)

        free_slots = min(self._batch_size, self._parallelism - len(in_flight))
        if free_slots:
            entries = self._consumer.read_new(
                self._stream_key,
                self._group_name,
                self._consumer_name,
                count=free_slots,
                block_ms=self._block_ms or DEFAULT_BLOCK_MS,
            )
            for entry in entries:
                if entry.entry_id not in in_flight:
                    in_flight[entry.entry_id] = executor.submit(self._process_entry_outcome, entry)

    def start(self) -> None:
        """Start the ingestion worker in a background daemon thread (idempotent)."""
        with self._lifecycle_lock:
            if self.is_running:
                return
            stop_event = threading.Event()
            thread = threading.Thread(
                target=self.run_forever,
                args=(stop_event,),
                name=f"ingestion-worker-{self._consumer_name}",
                daemon=True,
            )
            self._stop_event = stop_event
            self._thread = thread
            thread.start()

    def stop(self, timeout: float = 5.0) -> None:
        """Signal the background worker thread to stop and wait up to timeout seconds."""
        with self._lifecycle_lock:
            stop_event = self._stop_event
            thread = self._thread
            if stop_event is not None:
                stop_event.set()

        if thread is not None and thread.is_alive():
            thread.join(timeout=timeout)

        with self._lifecycle_lock:
            if self._thread is thread and (thread is None or not thread.is_alive()):
                self._thread = None
                self._stop_event = None
