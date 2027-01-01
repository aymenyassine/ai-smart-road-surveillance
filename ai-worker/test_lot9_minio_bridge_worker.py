"""Unit tests for Lot 9: MinIO download, MQTT->Redis bridge, IngestionWorker, config and app lifespan."""

from __future__ import annotations

import io
import json
import os
import queue
import threading
import unittest
from collections.abc import Collection
from unittest import mock

from PIL import Image

from app.backend_client import (
    AlertSummaryResult,
    BackendClientError,
    DetectionIngestionPayload,
    DetectionIngestionResult,
)
from app.config import Settings, load_settings
from app.ingestion_worker import (
    IngestionWorker,
    StreamEntry,
)
from app.minio_storage import (
    CaptureStorageError,
    CaptureStorageNotConfiguredError,
    MinioCaptureStorage,
    validate_capture_object_key,
)
from app.models import (
    BoundingBox,
    DetectorResult,
    MakeModelPrediction,
    OcrPrediction,
    PlateDetection,
    VehicleDetection,
)
from app.mqtt_redis_bridge import (
    BridgePublishError,
    InvalidPassageMessageError,
    MAX_MQTT_PAYLOAD_BYTES,
    MqttToRedisBridge,
    PassageEventMessage,
    RedisStreamPublisher,
    parse_passage_message,
)
from app.pipeline import InferencePipeline

try:
    from fastapi.testclient import TestClient
    from app.main import create_app

    HAS_FASTAPI = True
except ImportError:
    HAS_FASTAPI = False


def _make_jpeg_bytes(
    width: int = 80,
    height: int = 60,
    color: tuple[int, int, int] = (200, 30, 30),
) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), color=color).save(buffer, format="JPEG")
    return buffer.getvalue()


class _FakeMinioResponse:
    """Chunked HTTP response fake tracking close() and release_conn() calls."""

    def __init__(self, chunks: list[bytes]) -> None:
        self._chunks = list(chunks)
        self.closed = False
        self.released = False

    def read(self, _amt: int = -1) -> bytes:
        if not self._chunks:
            return b""
        return self._chunks.pop(0)

    def close(self) -> None:
        self.closed = True

    def release_conn(self) -> None:
        self.released = True


class _FakeMinioDownloadClient:
    """Fake MinIO client for download_capture tests."""

    def __init__(
        self,
        response: _FakeMinioResponse | None = None,
        error: Exception | None = None,
    ) -> None:
        self._response = response
        self._error = error
        self.calls: list[tuple[str, str]] = []

    def get_object(self, bucket_name: str, object_name: str) -> _FakeMinioResponse:
        self.calls.append((bucket_name, object_name))
        if self._error is not None:
            raise self._error
        assert self._response is not None
        return self._response


class _FakeRedisClient:
    """Fake Redis client recording xadd arguments."""

    def __init__(self, entry_id: str = "1700000000000-0", error: Exception | None = None) -> None:
        self.entry_id = entry_id
        self.error = error
        self.xadd_calls: list[tuple[str, dict[str, str], int | None, bool]] = []

    def xadd(
        self,
        name: str,
        fields: dict[str, str],
        *,
        maxlen: int | None = None,
        approximate: bool = True,
    ) -> str:
        if self.error is not None:
            raise self.error
        self.xadd_calls.append((name, dict(fields), maxlen, approximate))
        return self.entry_id


class _FakeStreamPublisher:
    """Fake RedisStreamPublisherPort for MqttToRedisBridge tests."""

    def __init__(self, error: Exception | None = None) -> None:
        self.error = error
        self.events: list[PassageEventMessage] = []

    def publish_passage(self, event: PassageEventMessage) -> str:
        if self.error is not None:
            raise self.error
        self.events.append(event)
        return f"1700000000000-{len(self.events)}"


class _FakeDetector:
    vehicle_model_loaded = True
    plate_model_loaded = True

    def detect(self, _image: object) -> DetectorResult:
        return DetectorResult(
            vehicle=VehicleDetection(
                categorie_ia="VOITURE",
                confidence=0.92,
                bbox=BoundingBox(x1=5, y1=5, x2=70, y2=55),
            ),
            plate=PlateDetection(
                confidence=0.87,
                bbox=BoundingBox(x1=20, y1=35, x2=55, y2=48),
            ),
        )


class _FakeColorEstimator:
    def estimate(self, _vehicle_image: object) -> str | None:
        return "ROUGE"


class _FakeVehicleClassifier:
    is_loaded = True

    def classify(self, _vehicle_image: object) -> MakeModelPrediction | None:
        return MakeModelPrediction(
            marque_ia="Dacia",
            modele_ia="Sandero",
            confidence=0.89,
        )


class _FakeOcrEngine:
    def read_plate(self, _plate_image: object) -> OcrPrediction:
        return OcrPrediction(matricule_lu="48021|ب|6", confidence=0.95)


class _FakeBackendClient:
    """Fake backend client simulating idempotency and optional HTTP errors."""

    def __init__(self, error: Exception | None = None) -> None:
        self.error = error
        self.payloads: list[DetectionIngestionPayload] = []
        self.results: list[DetectionIngestionResult] = []
        self._seen_event_ids: set[str] = set()

    def send_detection(
        self,
        payload: DetectionIngestionPayload,
    ) -> DetectionIngestionResult:
        if self.error is not None:
            raise self.error
        self.payloads.append(payload)
        duplicate = payload.event_id in self._seen_event_ids
        self._seen_event_ids.add(payload.event_id)
        result = DetectionIngestionResult(
            detection_id=101,
            event_id=payload.event_id,
            camera_id=payload.camera_id,
            captured_at=payload.captured_at,
            matricule_lu=payload.matricule_lu,
            duplicate=duplicate,
            alert=AlertSummaryResult(
                alert_id=7,
                signalement_id=3,
                type_alerte="VEHICLE_MATCH",
                statut="NEW",
                created_at=payload.captured_at,
            ),
        )
        self.results.append(result)
        return result


class _FakeCaptureStoragePort:
    """Fake CaptureStoragePort serving downloaded captures or raising errors."""

    def __init__(
        self,
        objects: dict[str, bytes] | None = None,
        error: Exception | None = None,
    ) -> None:
        self._objects = dict(objects or {})
        self._error = error
        self.downloaded_keys: list[str] = []

    def upload_capture(self, camera_id: str, event_id: str, jpeg_bytes: bytes) -> str:
        key = f"captures/{camera_id}/{event_id}.jpg"
        self._objects[key] = jpeg_bytes
        return key

    def download_capture(self, object_key: str, *, max_bytes: int = 5 * 1024 * 1024) -> bytes:
        del max_bytes
        self.downloaded_keys.append(object_key)
        if self._error is not None:
            raise self._error
        if object_key not in self._objects:
            raise CaptureStorageError(f"Object not found: {object_key}")
        return self._objects[object_key]


class _FakeRedisStreamConsumer:
    """Fake RedisStreamConsumerPort for IngestionWorker unit tests."""

    def __init__(
        self,
        *,
        new_entries: list[StreamEntry] | None = None,
        reclaimed_entries: list[StreamEntry] | None = None,
        delivery_counts: dict[str, int] | None = None,
    ) -> None:
        self._new_entries = list(new_entries or [])
        self._reclaimed_entries = list(reclaimed_entries or [])
        self._delivery_counts = dict(delivery_counts or {})
        self.ensured_groups: list[tuple[str, str]] = []
        self.acked: list[tuple[str, str, str]] = []
        self.dlq_entries: list[tuple[str, StreamEntry, str]] = []

    def ensure_group(self, stream_key: str, group_name: str) -> None:
        self.ensured_groups.append((stream_key, group_name))

    def read_new(
        self,
        stream_key: str,
        group_name: str,
        consumer_name: str,
        *,
        count: int,
        block_ms: int,
    ) -> list[StreamEntry]:
        del stream_key, group_name, consumer_name, count, block_ms
        entries = list(self._new_entries)
        self._new_entries.clear()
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
        del stream_key, group_name, consumer_name, min_idle_ms, count
        entries = [
            entry for entry in self._reclaimed_entries if entry.entry_id not in exclude_entry_ids
        ]
        self._reclaimed_entries = [
            entry for entry in self._reclaimed_entries if entry.entry_id in exclude_entry_ids
        ]
        return entries

    def ack(self, stream_key: str, group_name: str, entry_id: str) -> None:
        self.acked.append((stream_key, group_name, entry_id))

    def delivery_count(self, stream_key: str, group_name: str, entry_id: str) -> int:
        del stream_key, group_name
        return self._delivery_counts.get(entry_id, 1)

    def move_to_dead_letter(
        self,
        dlq_stream_key: str,
        entry: StreamEntry,
        reason: str,
    ) -> str:
        self.dlq_entries.append((dlq_stream_key, entry, reason))
        return f"dlq-{len(self.dlq_entries)}"


class _FakeBackgroundService:
    """Fake BackgroundServicePort tracking start/stop lifecycle calls."""

    def __init__(self) -> None:
        self.start_count = 0
        self.stop_count = 0
        self._running = False

    def start(self) -> None:
        self.start_count += 1
        self._running = True

    def stop(self) -> None:
        self.stop_count += 1
        self._running = False

    @property
    def is_running(self) -> bool:
        return self._running


class MinioDownloadTests(unittest.TestCase):
    """Tests for validate_capture_object_key and MinioCaptureStorage.download_capture."""

    def test_validate_capture_object_key_accepts_valid_and_rejects_unsafe_keys(self) -> None:
        self.assertEqual(
            validate_capture_object_key("captures/maarif-pilot/evt-1.jpg"),
            "captures/maarif-pilot/evt-1.jpg",
        )
        unsafe_keys = [
            "/etc/passwd",
            "../secret.jpg",
            "captures/../x.jpg",
            r"a\b",
            "captures/cam/evt\x00.jpg",
            "captures//evt-1.jpg",
            "captures/maarif/",
            "",
            "   ",
            "captures/" + ("a" * 250),
        ]
        for bad_key in unsafe_keys:
            with self.subTest(object_key=bad_key):
                with self.assertRaises(ValueError):
                    validate_capture_object_key(bad_key)

    def test_download_capture_reads_multiple_chunks_and_closes_response(self) -> None:
        chunks = [b"\xff\xd8\xff", b"chunk-1-", b"chunk-2"]
        response = _FakeMinioResponse(chunks)
        client = _FakeMinioDownloadClient(response=response)
        storage = MinioCaptureStorage(
            endpoint="minio:9000",
            access_key="key",
            secret_key="secret",
            bucket="smartroad-captures",
            client=client,
        )

        payload = storage.download_capture("captures/maarif-pilot/evt-1.jpg")

        self.assertEqual(payload, b"".join(chunks))
        self.assertEqual(client.calls, [("smartroad-captures", "captures/maarif-pilot/evt-1.jpg")])
        self.assertTrue(response.closed)
        self.assertTrue(response.released)

    def test_download_capture_exceeding_max_bytes_raises_and_closes_response(self) -> None:
        response = _FakeMinioResponse([b"123456", b"7890"])
        client = _FakeMinioDownloadClient(response=response)
        storage = MinioCaptureStorage(
            endpoint="minio:9000",
            access_key="key",
            secret_key="secret",
            client=client,
        )

        with self.assertRaises(CaptureStorageError):
            storage.download_capture("captures/maarif-pilot/evt-big.jpg", max_bytes=8)

        self.assertTrue(response.closed)
        self.assertTrue(response.released)

    def test_download_capture_empty_sdk_error_and_unconfigured(self) -> None:
        empty_response = _FakeMinioResponse([])
        empty_storage = MinioCaptureStorage(
            endpoint="minio:9000",
            access_key="key",
            secret_key="secret",
            client=_FakeMinioDownloadClient(response=empty_response),
        )
        with self.assertRaises(CaptureStorageError):
            empty_storage.download_capture("captures/maarif-pilot/empty.jpg")
        self.assertTrue(empty_response.closed)
        self.assertTrue(empty_response.released)

        sdk_error_storage = MinioCaptureStorage(
            endpoint="minio:9000",
            access_key="key",
            secret_key="secret",
            client=_FakeMinioDownloadClient(error=RuntimeError("S3 timeout")),
        )
        with self.assertRaises(CaptureStorageError):
            sdk_error_storage.download_capture("captures/maarif-pilot/timeout.jpg")

        unconfigured_storage = MinioCaptureStorage(
            endpoint="minio:9000",
            access_key="CHANGE_ME_ACCESS",
            secret_key="CHANGE_ME_SECRET",
        )
        with self.assertRaises(CaptureStorageNotConfiguredError):
            unconfigured_storage.download_capture("captures/maarif-pilot/evt-1.jpg")


class MqttToRedisBridgeTests(unittest.TestCase):
    """Tests for parse_passage_message, RedisStreamPublisher, and MqttToRedisBridge."""

    def _valid_payload_dict(self) -> dict[str, object]:
        return {
            "event_id": "evt-maarif-001",
            "camera_id": "maarif-pilot",
            "sensor_id": "loop-1",
            "captured_at": "2026-12-07T20:30:00+00:00",
            "s3_key": "captures/maarif-pilot/evt-maarif-001.jpg",
            "image_path": "/api/v1/passages/evt-maarif-001/image",
        }

    def test_parse_passage_message_valid_payload(self) -> None:
        raw = json.dumps(self._valid_payload_dict()).encode("utf-8")
        message = parse_passage_message(raw)

        self.assertIsInstance(message, PassageEventMessage)
        self.assertEqual(message.event_id, "evt-maarif-001")
        self.assertEqual(message.camera_id, "maarif-pilot")
        self.assertEqual(message.sensor_id, "loop-1")
        self.assertEqual(message.captured_at, "2026-12-07T20:30:00+00:00")
        self.assertEqual(message.s3_key, "captures/maarif-pilot/evt-maarif-001.jpg")

    def test_parse_passage_message_rejects_invalid_and_unsafe_payloads(self) -> None:
        with self.assertRaises(InvalidPassageMessageError):
            parse_passage_message(b"{not-valid-json")

        oversized = b"x" * (MAX_MQTT_PAYLOAD_BYTES + 1)
        with self.assertRaises(InvalidPassageMessageError):
            parse_passage_message(oversized)

        bad_mutations: list[dict[str, object]] = [
            {**self._valid_payload_dict(), "event_id": "../evil"},
            {**self._valid_payload_dict(), "camera_id": "cam/traversal"},
            {**self._valid_payload_dict(), "captured_at": "2026-12-07T20:30:00"},
            {**self._valid_payload_dict(), "captured_at": "not-a-timestamp"},
            {k: v for k, v in self._valid_payload_dict().items() if k != "s3_key"},
            {**self._valid_payload_dict(), "s3_key": None},
            {**self._valid_payload_dict(), "s3_key": "captures/../secret.jpg"},
        ]
        for bad_dict in bad_mutations:
            with self.subTest(payload=bad_dict):
                with self.assertRaises(InvalidPassageMessageError):
                    parse_passage_message(json.dumps(bad_dict))

    def test_redis_stream_publisher_calls_xadd_and_hides_password_in_repr(self) -> None:
        fake_redis = _FakeRedisClient(entry_id="1700000000000-1")
        publisher = RedisStreamPublisher(
            redis_url="redis://:TOPSECRET@redis:6379/0",
            stream_key="smartroad:passages",
            maxlen=10_000,
            client=fake_redis,
        )

        self.assertNotIn("TOPSECRET", repr(publisher))
        self.assertNotIn("redis://", repr(publisher))

        event = parse_passage_message(json.dumps(self._valid_payload_dict()))
        entry_id = publisher.publish_passage(event)

        self.assertEqual(entry_id, "1700000000000-1")
        self.assertEqual(len(fake_redis.xadd_calls), 1)
        stream_key, fields, maxlen, approximate = fake_redis.xadd_calls[0]
        self.assertEqual(stream_key, "smartroad:passages")
        self.assertEqual(fields["event_id"], "evt-maarif-001")
        self.assertEqual(fields["s3_key"], "captures/maarif-pilot/evt-maarif-001.jpg")
        self.assertEqual(maxlen, 10_000)
        self.assertTrue(approximate)

    def test_bridge_handle_raw_payload_preserves_event_id_and_swallows_errors(self) -> None:
        publisher = _FakeStreamPublisher()
        bridge = MqttToRedisBridge("mosquitto", 1883, "smartroad/passages", publisher)

        entry_id = bridge.handle_raw_payload(json.dumps(self._valid_payload_dict()).encode("utf-8"))
        self.assertIsNotNone(entry_id)
        self.assertEqual(len(publisher.events), 1)
        self.assertEqual(publisher.events[0].event_id, "evt-maarif-001")

        self.assertIsNone(bridge.handle_raw_payload(b"{invalid"))

        failing_bridge = MqttToRedisBridge(
            "mosquitto",
            1883,
            "smartroad/passages",
            _FakeStreamPublisher(error=BridgePublishError("redis down")),
        )
        self.assertIsNone(
            failing_bridge.handle_raw_payload(json.dumps(self._valid_payload_dict()))
        )


class IngestionWorkerTests(unittest.TestCase):
    """Tests for IngestionWorker consumer-group processing, reclaim, retries, and DLQ."""

    def _build_pipeline(self, backend_client: _FakeBackendClient) -> InferencePipeline:
        return InferencePipeline(
            detector=_FakeDetector(),
            color_estimator=_FakeColorEstimator(),
            vehicle_classifier=_FakeVehicleClassifier(),
            ocr_engine=_FakeOcrEngine(),
            backend_client=backend_client,
        )

    def _make_entry(
        self,
        entry_id: str = "1700000000000-0",
        event_id: str = "evt-worker-1",
        s3_key: str = "captures/maarif-pilot/evt-worker-1.jpg",
    ) -> StreamEntry:
        return StreamEntry(
            entry_id=entry_id,
            fields={
                "event_id": event_id,
                "camera_id": "maarif-pilot",
                "captured_at": "2026-12-07T20:45:00+00:00",
                "s3_key": s3_key,
            },
        )

    def test_ensure_ready_calls_ensure_group(self) -> None:
        consumer = _FakeRedisStreamConsumer()
        storage = _FakeCaptureStoragePort()
        pipeline = self._build_pipeline(_FakeBackendClient())
        worker = IngestionWorker(
            consumer,
            storage,
            pipeline,
            stream_key="smartroad:passages",
            group_name="ai-workers",
        )

        worker.ensure_ready()

        self.assertEqual(consumer.ensured_groups, [("smartroad:passages", "ai-workers")])

    def test_nominal_xreadgroup_downloads_analyzes_sends_and_acks(self) -> None:
        entry = self._make_entry(event_id="evt-nominal-1", s3_key="captures/maarif-pilot/evt-nominal-1.jpg")
        consumer = _FakeRedisStreamConsumer(new_entries=[entry])
        storage = _FakeCaptureStoragePort(objects={entry.fields["s3_key"]: _make_jpeg_bytes()})
        backend = _FakeBackendClient()
        worker = IngestionWorker(consumer, storage, self._build_pipeline(backend))

        stats = worker.run_once(include_reclaim=False)

        self.assertEqual(stats.processed, 1)
        self.assertEqual(stats.acked, 1)
        self.assertEqual(stats.failed, 0)
        self.assertEqual(storage.downloaded_keys, ["captures/maarif-pilot/evt-nominal-1.jpg"])
        self.assertEqual(len(backend.payloads), 1)
        self.assertEqual(backend.payloads[0].event_id, "evt-nominal-1")
        self.assertEqual(backend.payloads[0].image_s3_key, "captures/maarif-pilot/evt-nominal-1.jpg")
        self.assertFalse(backend.results[0].duplicate)
        self.assertEqual(consumer.acked, [("smartroad:passages", "ai-workers", entry.entry_id)])

    def test_run_forever_processes_third_arrival_while_two_captures_are_pending(self) -> None:
        entries = [
            self._make_entry(
                entry_id=f"1700000000000-{index}",
                event_id=f"evt-parallel-{index}",
                s3_key=f"captures/maarif-pilot/evt-parallel-{index}.jpg",
            )
            for index in range(3)
        ]
        arrivals: queue.Queue[StreamEntry] = queue.Queue()
        started = {entry.fields["event_id"]: threading.Event() for entry in entries}
        unblock = threading.Event()
        last_ack = threading.Event()
        consumer = _FakeRedisStreamConsumer()
        storage = _FakeCaptureStoragePort(objects={
            entry.fields["s3_key"]: _make_jpeg_bytes() for entry in entries
        })
        pipeline = self._build_pipeline(_FakeBackendClient())

        def read_new(*_args: object, **_kwargs: object) -> list[StreamEntry]:
            try:
                return [arrivals.get(timeout=0.05)]
            except queue.Empty:
                return []

        def analyze_jpeg(*, event_id: str, **_kwargs: object) -> None:
            started[event_id].set()
            if event_id != entries[-1].fields["event_id"]:
                unblock.wait(timeout=5)

        def ack(_stream: str, _group: str, entry_id: str) -> None:
            if entry_id == entries[-1].entry_id:
                last_ack.set()

        with (
            mock.patch.object(consumer, "read_new", side_effect=read_new),
            mock.patch.object(consumer, "ack", side_effect=ack) as ack_mock,
            mock.patch.object(pipeline, "analyze_jpeg", side_effect=analyze_jpeg),
        ):
            worker = IngestionWorker(consumer, storage, pipeline, parallelism=3)
            worker.start()
            try:
                for entry in entries:
                    arrivals.put(entry)
                    self.assertTrue(started[entry.fields["event_id"]].wait(timeout=2))
                self.assertTrue(last_ack.wait(timeout=2))
                self.assertEqual(
                    [call.args[-1] for call in ack_mock.call_args_list],
                    [entries[-1].entry_id],
                )
            finally:
                unblock.set()
                worker.stop()
            self.assertFalse(worker.is_running)
            self.assertCountEqual(
                [call.args[-1] for call in ack_mock.call_args_list],
                [entry.entry_id for entry in entries],
            )

    def test_xautoclaim_reclaims_stale_entry_preserves_event_id_and_acks(self) -> None:
        entry = self._make_entry(
            entry_id="1700000000000-9",
            event_id="evt-reclaim-1",
            s3_key="captures/maarif-pilot/evt-reclaim-1.jpg",
        )
        backend = _FakeBackendClient()
        # Simulate prior backend ingestion before crash (so replay returns duplicate=True).
        backend.send_detection(
            DetectionIngestionPayload(
                event_id="evt-reclaim-1",
                camera_id="maarif-pilot",
                captured_at="2026-12-07T20:45:00+00:00",
                image_s3_key="captures/maarif-pilot/evt-reclaim-1.jpg",
            )
        )

        consumer = _FakeRedisStreamConsumer(reclaimed_entries=[entry])
        storage = _FakeCaptureStoragePort(objects={entry.fields["s3_key"]: _make_jpeg_bytes()})
        worker = IngestionWorker(consumer, storage, self._build_pipeline(backend))

        stats = worker.run_once(include_reclaim=True)

        self.assertEqual(stats.reclaimed, 1)
        self.assertEqual(stats.acked, 1)
        self.assertEqual(len(backend.payloads), 2)
        self.assertEqual(backend.payloads[1].event_id, "evt-reclaim-1")
        self.assertTrue(backend.results[1].duplicate)
        self.assertEqual(consumer.acked, [("smartroad:passages", "ai-workers", entry.entry_id)])

    def test_transient_storage_and_backend_503_errors_leave_entry_in_pel(self) -> None:
        entry = self._make_entry(event_id="evt-transient-1")

        # 1) Transient MinIO download error under max_delivery_attempts
        consumer_storage = _FakeRedisStreamConsumer(
            new_entries=[entry],
            delivery_counts={entry.entry_id: 2},
        )
        worker_storage = IngestionWorker(
            consumer_storage,
            _FakeCaptureStoragePort(error=CaptureStorageError("MinIO down")),
            self._build_pipeline(_FakeBackendClient()),
            max_delivery_attempts=5,
        )
        stats_storage = worker_storage.run_once(include_reclaim=False)
        self.assertEqual(stats_storage.failed, 1)
        self.assertEqual(stats_storage.acked, 0)
        self.assertEqual(consumer_storage.acked, [])
        self.assertEqual(consumer_storage.dlq_entries, [])

        # 2) Transient Backend 503 error under max_delivery_attempts
        consumer_backend = _FakeRedisStreamConsumer(
            new_entries=[entry],
            delivery_counts={entry.entry_id: 3},
        )
        worker_backend = IngestionWorker(
            consumer_backend,
            _FakeCaptureStoragePort(objects={entry.fields["s3_key"]: _make_jpeg_bytes()}),
            self._build_pipeline(
                _FakeBackendClient(error=BackendClientError("Service Unavailable", status_code=503))
            ),
            max_delivery_attempts=5,
        )
        stats_backend = worker_backend.run_once(include_reclaim=False)
        self.assertEqual(stats_backend.failed, 1)
        self.assertEqual(stats_backend.acked, 0)
        self.assertEqual(consumer_backend.acked, [])
        self.assertEqual(consumer_backend.dlq_entries, [])

    def test_max_attempts_and_permanent_errors_move_to_dlq_and_ack(self) -> None:
        # 1) Transient error reaching max_delivery_attempts -> DLQ + XACK
        retry_entry = self._make_entry(entry_id="1700000000001-0", event_id="evt-max-retry")
        consumer_retry = _FakeRedisStreamConsumer(
            new_entries=[retry_entry],
            delivery_counts={retry_entry.entry_id: 5},
        )
        worker_retry = IngestionWorker(
            consumer_retry,
            _FakeCaptureStoragePort(error=CaptureStorageError("MinIO still down")),
            self._build_pipeline(_FakeBackendClient()),
            max_delivery_attempts=5,
        )
        stats_retry = worker_retry.run_once(include_reclaim=False)
        self.assertEqual(stats_retry.dead_lettered, 1)
        self.assertEqual(len(consumer_retry.dlq_entries), 1)
        self.assertEqual(consumer_retry.dlq_entries[0][0], "smartroad:passages:dlq")
        self.assertEqual(
            consumer_retry.acked,
            [("smartroad:passages", "ai-workers", retry_entry.entry_id)],
        )

        # 2) Corrupted entry fields -> DLQ + XACK
        corrupt_entry = StreamEntry(entry_id="1700000000002-0", fields={"event_id": "../bad"})
        consumer_corrupt = _FakeRedisStreamConsumer(new_entries=[corrupt_entry])
        worker_corrupt = IngestionWorker(
            consumer_corrupt,
            _FakeCaptureStoragePort(),
            self._build_pipeline(_FakeBackendClient()),
        )
        stats_corrupt = worker_corrupt.run_once(include_reclaim=False)
        self.assertEqual(stats_corrupt.dead_lettered, 1)
        self.assertEqual(consumer_corrupt.dlq_entries[0][0], "smartroad:passages:dlq")
        self.assertEqual(
            consumer_corrupt.acked,
            [("smartroad:passages", "ai-workers", corrupt_entry.entry_id)],
        )

        # 3) Invalid JPEG payload (InvalidJpegError) -> DLQ + XACK
        bad_jpeg_entry = self._make_entry(
            entry_id="1700000000003-0",
            event_id="evt-bad-jpeg",
            s3_key="captures/maarif-pilot/evt-bad-jpeg.jpg",
        )
        consumer_jpeg = _FakeRedisStreamConsumer(new_entries=[bad_jpeg_entry])
        worker_jpeg = IngestionWorker(
            consumer_jpeg,
            _FakeCaptureStoragePort(objects={bad_jpeg_entry.fields["s3_key"]: b"not-a-jpeg"}),
            self._build_pipeline(_FakeBackendClient()),
        )
        stats_jpeg = worker_jpeg.run_once(include_reclaim=False)
        self.assertEqual(stats_jpeg.dead_lettered, 1)
        self.assertEqual(consumer_jpeg.dlq_entries[0][0], "smartroad:passages:dlq")
        self.assertEqual(
            consumer_jpeg.acked,
            [("smartroad:passages", "ai-workers", bad_jpeg_entry.entry_id)],
        )

        # 4) Permanent backend HTTP 400 -> DLQ + XACK
        bad_req_entry = self._make_entry(
            entry_id="1700000000004-0",
            event_id="evt-backend-400",
            s3_key="captures/maarif-pilot/evt-backend-400.jpg",
        )
        consumer_400 = _FakeRedisStreamConsumer(new_entries=[bad_req_entry])
        worker_400 = IngestionWorker(
            consumer_400,
            _FakeCaptureStoragePort(objects={bad_req_entry.fields["s3_key"]: _make_jpeg_bytes()}),
            self._build_pipeline(
                _FakeBackendClient(error=BackendClientError("Bad Request", status_code=400))
            ),
        )
        stats_400 = worker_400.run_once(include_reclaim=False)
        self.assertEqual(stats_400.dead_lettered, 1)
        self.assertEqual(consumer_400.dlq_entries[0][0], "smartroad:passages:dlq")
        self.assertEqual(
            consumer_400.acked,
            [("smartroad:passages", "ai-workers", bad_req_entry.entry_id)],
        )


class ConfigAndLifespanTests(unittest.TestCase):
    """Tests for Lot 9 Settings fields, secret masking, and FastAPI lifespan."""

    def test_settings_defaults_and_env_loading_and_secret_masking(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=True):
            default_settings = load_settings()
        self.assertFalse(default_settings.enable_mqtt_bridge)
        self.assertFalse(default_settings.enable_ingestion_worker)
        self.assertEqual(default_settings.redis_stream_key, "smartroad:passages")
        self.assertEqual(default_settings.mqtt_broker_host, "mosquitto")

        with mock.patch.dict(
            os.environ,
            {
                "MQTT_HOST": "alias-broker.local",
                "REDIS_STREAM_KEY": "smartroad:custom",
                "ENABLE_MQTT_BRIDGE": "true",
                "ENABLE_INGESTION_WORKER": "1",
                "REDIS_URL": "redis://:REDIS_SUPER_SECRET@redis:6379/0",
                "MINIO_SECRET_KEY": "MINIO_SUPER_SECRET",
                "KEYCLOAK_AI_WORKER_CLIENT_SECRET": "KEYCLOAK_SUPER_SECRET",
            },
            clear=True,
        ):
            alias_settings = load_settings()

        self.assertEqual(alias_settings.mqtt_broker_host, "alias-broker.local")
        self.assertEqual(alias_settings.redis_stream_key, "smartroad:custom")
        self.assertTrue(alias_settings.enable_mqtt_bridge)
        self.assertTrue(alias_settings.enable_ingestion_worker)

        rendered = repr(alias_settings)
        self.assertNotIn("REDIS_SUPER_SECRET", rendered)
        self.assertNotIn("MINIO_SUPER_SECRET", rendered)
        self.assertNotIn("KEYCLOAK_SUPER_SECRET", rendered)
        self.assertNotIn("redis://", rendered)

        with mock.patch.dict(
            os.environ,
            {
                "MQTT_BROKER_HOST": "primary-broker.local",
                "MQTT_HOST": "fallback-broker.local",
            },
            clear=True,
        ):
            primary_settings = load_settings()
        self.assertEqual(primary_settings.mqtt_broker_host, "primary-broker.local")

    @unittest.skipUnless(HAS_FASTAPI, "fastapi non installé sur l'hôte")
    def test_create_app_lifespan_starts_and_stops_injected_services_and_health(self) -> None:
        fake_bridge = _FakeBackgroundService()
        fake_worker = _FakeBackgroundService()
        app_settings = Settings(
            redis_url="redis://:HIDDEN_REDIS_PASS@redis:6379/0",
            minio_secret_key="HIDDEN_MINIO_SECRET",
            keycloak_ai_worker_client_secret="HIDDEN_KC_SECRET",
        )
        pipeline = InferencePipeline(
            detector=_FakeDetector(),
            color_estimator=_FakeColorEstimator(),
            vehicle_classifier=_FakeVehicleClassifier(),
            ocr_engine=_FakeOcrEngine(),
            backend_client=_FakeBackendClient(),
        )
        app = create_app(
            app_settings=app_settings,
            pipeline=pipeline,
            capture_storage=_FakeCaptureStoragePort(),
            mqtt_bridge=fake_bridge,
            ingestion_worker=fake_worker,
        )

        self.assertEqual(fake_bridge.start_count, 0)
        self.assertEqual(fake_worker.start_count, 0)

        with TestClient(app) as client:
            self.assertEqual(fake_bridge.start_count, 1)
            self.assertEqual(fake_worker.start_count, 1)
            self.assertTrue(fake_bridge.is_running)
            self.assertTrue(fake_worker.is_running)

            response = client.get("/health")
            self.assertEqual(response.status_code, 200)
            payload = response.json()
            self.assertTrue(payload["mqtt_bridge_enabled"])
            self.assertTrue(payload["ingestion_worker_enabled"])

            serialized = json.dumps(payload)
            self.assertNotIn("HIDDEN_REDIS_PASS", serialized)
            self.assertNotIn("HIDDEN_MINIO_SECRET", serialized)
            self.assertNotIn("HIDDEN_KC_SECRET", serialized)

        self.assertEqual(fake_bridge.stop_count, 1)
        self.assertEqual(fake_worker.stop_count, 1)
        self.assertFalse(fake_bridge.is_running)
        self.assertFalse(fake_worker.is_running)


if __name__ == "__main__":
    unittest.main()
