"""Unit tests for IoT MinIO capture storage and SQLite/MQTT/HTTP receiver."""

from __future__ import annotations

import io
import json
import math
import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from PIL import Image

import receiver
import storage

try:
    from fastapi.testclient import TestClient

    HAS_FASTAPI = receiver.FastAPI is not None
except ImportError:
    HAS_FASTAPI = False


def _make_jpeg_bytes(
    width: int = 32,
    height: int = 24,
    color: tuple[int, int, int] = (200, 30, 30),
) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), color=color).save(buffer, format="JPEG")
    return buffer.getvalue()


class _FakeMinioClient:
    """In-memory fake MinIO client recording put_object calls."""

    def __init__(self, error: Exception | None = None) -> None:
        self.error = error
        self.calls: list[dict[str, object]] = []

    def put_object(
        self,
        bucket_name: str,
        object_name: str,
        data: io.BytesIO,
        length: int,
        content_type: str = "",
    ) -> None:
        if self.error is not None:
            raise self.error
        payload = data.read()
        self.calls.append(
            {
                "bucket": bucket_name,
                "object_key": object_name,
                "length": length,
                "content_type": content_type,
                "payload": payload,
            }
        )


class _FakeCaptureStorage:
    """Injectable CaptureObjectStoragePort double for FastAPI endpoint tests."""

    def __init__(
        self,
        *,
        configured: bool = True,
        error: Exception | None = None,
    ) -> None:
        self._configured = configured
        self._error = error
        self.uploads: list[tuple[str, str, bytes]] = []

    @property
    def is_configured(self) -> bool:
        return self._configured

    def upload_capture(
        self,
        camera_id: str,
        event_id: str,
        jpeg_bytes: bytes,
    ) -> str:
        if self._error is not None:
            raise self._error
        self.uploads.append((camera_id, event_id, jpeg_bytes))
        return storage.build_capture_object_key(camera_id, event_id)


class IoTMinioStorageTests(unittest.TestCase):
    """Tests for IoTMinioStorage validation, env loading, secret safety, and uploads."""

    def test_build_capture_object_key_valid_format(self) -> None:
        key = storage.build_capture_object_key("maarif-cam_01", "evt-2026_001")
        self.assertEqual(key, "captures/maarif-cam_01/evt-2026_001.jpg")

    def test_build_capture_object_key_rejects_traversal_and_invalid_identifiers(self) -> None:
        invalid_values = [
            "",
            "../etc",
            "cam/sub",
            "cam 01",
            "a" * 65,
            "cam..01",
            "cam\x00id",
        ]
        for bad in invalid_values:
            with self.subTest(camera_id=bad):
                with self.assertRaises(ValueError):
                    storage.build_capture_object_key(bad, "evt-1")
            with self.subTest(event_id=bad):
                with self.assertRaises(ValueError):
                    storage.build_capture_object_key("cam-1", bad)

    def test_is_configured_rejects_placeholders_and_empty_values(self) -> None:
        cases = [
            ("minio:9000", "CHANGE_ME_KEY", "valid-secret", "smartroad-captures"),
            ("minio:9000", "valid-key", "change_me_secret", "smartroad-captures"),
            ("CHANGE_ME_HOST", "valid-key", "valid-secret", "smartroad-captures"),
            ("minio:9000", "valid-key", "valid-secret", "change_me_bucket"),
            ("", "valid-key", "valid-secret", "smartroad-captures"),
            ("minio:9000", "   ", "valid-secret", "smartroad-captures"),
            ("minio:9000", "valid-key", "", "smartroad-captures"),
            ("minio:9000", "valid-key", "valid-secret", ""),
        ]
        for endpoint, access_key, secret_key, bucket in cases:
            with self.subTest(endpoint=endpoint, access_key=access_key, secret_key=secret_key, bucket=bucket):
                adapter = storage.IoTMinioStorage(
                    endpoint=endpoint,
                    access_key=access_key,
                    secret_key=secret_key,
                    bucket=bucket,
                )
                self.assertFalse(adapter.is_configured)

        valid_adapter = storage.IoTMinioStorage(
            endpoint="minio:9000",
            access_key="smartroad-iot",
            secret_key="s3cr3t-value",
            bucket="smartroad-captures",
        )
        self.assertTrue(valid_adapter.is_configured)

    def test_repr_never_exposes_access_or_secret_key(self) -> None:
        adapter = storage.IoTMinioStorage(
            endpoint="minio:9000",
            access_key="TOP_ACCESS_KEY_999",
            secret_key="SUPER_SECRET_KEY_999",
            bucket="smartroad-captures",
        )
        rendered = repr(adapter)
        self.assertNotIn("TOP_ACCESS_KEY_999", rendered)
        self.assertNotIn("SUPER_SECRET_KEY_999", rendered)
        self.assertIn("minio:9000", rendered)
        self.assertIn("smartroad-captures", rendered)

    def test_timeout_seconds_validation(self) -> None:
        invalid_timeouts: list[object] = [0, -1, -0.5, math.nan, math.inf, -math.inf, True, False]
        for bad_timeout in invalid_timeouts:
            with self.subTest(timeout_seconds=bad_timeout):
                with self.assertRaises(ValueError):
                    storage.IoTMinioStorage(
                        endpoint="minio:9000",
                        access_key="key",
                        secret_key="secret",
                        timeout_seconds=bad_timeout,  # type: ignore[arg-type]
                    )

    def test_from_env_reads_variables_and_strips_http_schemes(self) -> None:
        http_adapter = storage.IoTMinioStorage.from_env(
            {
                "MINIO_ENDPOINT": "http://minio.local:9000/",
                "MINIO_ACCESS_KEY": "iot-user",
                "MINIO_SECRET_KEY": "iot-pass",
                "MINIO_BUCKET_CAPTURES": "custom-captures",
                "MINIO_SECURE": "false",
                "MINIO_TIMEOUT_SECONDS": "12.5",
            }
        )
        self.assertTrue(http_adapter.is_configured)
        self.assertIn("endpoint='minio.local:9000'", repr(http_adapter))
        self.assertIn("bucket='custom-captures'", repr(http_adapter))
        self.assertIn("secure=False", repr(http_adapter))
        self.assertIn("timeout_seconds=12.5", repr(http_adapter))
        self.assertNotIn("iot-user", repr(http_adapter))
        self.assertNotIn("iot-pass", repr(http_adapter))

        https_adapter = storage.IoTMinioStorage.from_env(
            {
                "MINIO_ENDPOINT": "https://minio.secure.local:9443/",
                "MINIO_ACCESS_KEY": "iot-user",
                "MINIO_SECRET_KEY": "iot-pass",
                "MINIO_SECURE": "false",
            }
        )
        self.assertTrue(https_adapter.is_configured)
        self.assertIn("endpoint='minio.secure.local:9443'", repr(https_adapter))
        self.assertIn("secure=True", repr(https_adapter))

        empty_adapter = storage.IoTMinioStorage.from_env({})
        self.assertFalse(empty_adapter.is_configured)

    def test_upload_capture_success_with_injected_client(self) -> None:
        fake_client = _FakeMinioClient()
        adapter = storage.IoTMinioStorage(
            endpoint="minio:9000",
            access_key="key",
            secret_key="secret",
            bucket="smartroad-captures",
            client=fake_client,
        )
        jpeg_bytes = _make_jpeg_bytes()

        object_key = adapter.upload_capture("maarif-pilot", "evt-42", jpeg_bytes)

        self.assertEqual(object_key, "captures/maarif-pilot/evt-42.jpg")
        self.assertEqual(len(fake_client.calls), 1)
        call = fake_client.calls[0]
        self.assertEqual(call["bucket"], "smartroad-captures")
        self.assertEqual(call["object_key"], "captures/maarif-pilot/evt-42.jpg")
        self.assertEqual(call["content_type"], "image/jpeg")
        self.assertEqual(call["length"], len(jpeg_bytes))
        self.assertEqual(call["payload"], jpeg_bytes)

    def test_upload_capture_wraps_sdk_failure_and_handles_unconfigured(self) -> None:
        failing_client = _FakeMinioClient(error=RuntimeError("connection refused"))
        adapter = storage.IoTMinioStorage(
            endpoint="minio:9000",
            access_key="key",
            secret_key="secret",
            client=failing_client,
        )
        with self.assertRaises(storage.IoTStorageError):
            adapter.upload_capture("maarif-pilot", "evt-43", _make_jpeg_bytes())

        unconfigured = storage.IoTMinioStorage(
            endpoint="",
            access_key="CHANGE_ME_ACCESS",
            secret_key="CHANGE_ME_SECRET",
        )
        with self.assertRaises(storage.IoTStorageNotConfiguredError):
            unconfigured.upload_capture("maarif-pilot", "evt-44", _make_jpeg_bytes())


class IoTReceiverSqliteAndMqttTests(unittest.TestCase):
    """Tests for SQLite schema migration and MQTT publication retry logic."""

    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = str(Path(self._tmpdir.name) / "passages.sqlite")

    def tearDown(self) -> None:
        self._tmpdir.cleanup()

    def test_init_database_migrates_legacy_table_without_losing_rows(self) -> None:
        legacy_meta = json.dumps(
            {
                "event_id": "evt-legacy-1",
                "camera_id": "maarif-pilot",
                "sensor_id": "loop-1",
                "captured_at": "2026-12-07T20:00:00+00:00",
            }
        )
        legacy_jpeg = _make_jpeg_bytes()

        with closing(sqlite3.connect(self.db_path)) as conn, conn:
            conn.execute(
                """CREATE TABLE passages(
                    id TEXT PRIMARY KEY,
                    metadata TEXT NOT NULL,
                    jpeg BLOB NOT NULL,
                    sent INTEGER NOT NULL DEFAULT 0
                )"""
            )
            conn.execute(
                "INSERT INTO passages(id, metadata, jpeg, sent) VALUES(?, ?, ?, 0)",
                ("evt-legacy-1", legacy_meta, legacy_jpeg),
            )

        receiver.init_database(self.db_path)

        with closing(sqlite3.connect(self.db_path)) as conn:
            columns = {
                row[1] for row in conn.execute("PRAGMA table_info(passages)").fetchall()
            }
            self.assertIn("s3_key", columns)
            row = conn.execute(
                "SELECT id, metadata, jpeg, s3_key, sent FROM passages WHERE id=?",
                ("evt-legacy-1",),
            ).fetchone()

        self.assertIsNotNone(row)
        self.assertEqual(row[0], "evt-legacy-1")
        self.assertEqual(row[1], legacy_meta)
        self.assertEqual(bytes(row[2]), legacy_jpeg)
        self.assertIsNone(row[3])
        self.assertEqual(row[4], 0)

    def test_publish_next_pending_marks_sent_on_success_and_keeps_unsent_on_error(self) -> None:
        receiver.init_database(self.db_path)
        event_payload = {
            "event_id": "evt-mqtt-1",
            "camera_id": "maarif-pilot",
            "sensor_id": "loop-1",
            "captured_at": "2026-12-07T20:10:00+00:00",
            "s3_key": "captures/maarif-pilot/evt-mqtt-1.jpg",
        }
        with closing(sqlite3.connect(self.db_path)) as conn, conn:
            conn.execute(
                "INSERT INTO passages(id, metadata, jpeg, s3_key, sent) VALUES(?, ?, ?, ?, 0)",
                (
                    "evt-mqtt-1",
                    json.dumps(event_payload),
                    _make_jpeg_bytes(),
                    event_payload["s3_key"],
                ),
            )

        def failing_publish(_topic: str, _payload: str, _host: str, _port: int) -> None:
            raise OSError("broker unreachable")

        first_attempt = receiver.publish_next_pending(
            db_path=self.db_path,
            mqtt_host="mosquitto",
            mqtt_port=1883,
            mqtt_topic="smartroad/passages",
            mqtt_publish_fn=failing_publish,
        )
        self.assertFalse(first_attempt)

        with closing(sqlite3.connect(self.db_path)) as conn:
            sent_after_failure = conn.execute(
                "SELECT sent FROM passages WHERE id=?",
                ("evt-mqtt-1",),
            ).fetchone()[0]
        self.assertEqual(sent_after_failure, 0)

        published_messages: list[tuple[str, str, str, int]] = []

        def succeeding_publish(topic: str, payload: str, host: str, port: int) -> None:
            published_messages.append((topic, payload, host, port))

        second_attempt = receiver.publish_next_pending(
            db_path=self.db_path,
            mqtt_host="mosquitto",
            mqtt_port=1883,
            mqtt_topic="smartroad/passages",
            mqtt_publish_fn=succeeding_publish,
        )
        self.assertTrue(second_attempt)
        self.assertEqual(len(published_messages), 1)
        topic, payload_str, host, port = published_messages[0]
        self.assertEqual((topic, host, port), ("smartroad/passages", "mosquitto", 1883))
        self.assertEqual(json.loads(payload_str)["event_id"], "evt-mqtt-1")

        with closing(sqlite3.connect(self.db_path)) as conn:
            sent_after_success = conn.execute(
                "SELECT sent FROM passages WHERE id=?",
                ("evt-mqtt-1",),
            ).fetchone()[0]
        self.assertEqual(sent_after_success, 1)

        no_more = receiver.publish_next_pending(
            db_path=self.db_path,
            mqtt_host="mosquitto",
            mqtt_port=1883,
            mqtt_topic="smartroad/passages",
            mqtt_publish_fn=succeeding_publish,
        )
        self.assertFalse(no_more)


@unittest.skipUnless(HAS_FASTAPI, "fastapi non installé sur l'hôte")
class IoTReceiverHttpTests(unittest.TestCase):
    """HTTP tests for FastAPI endpoints in iot/receiver.py."""

    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = str(Path(self._tmpdir.name) / "http_passages.sqlite")

    def tearDown(self) -> None:
        self._tmpdir.cleanup()

    def _headers(self, event_id: str = "evt-http-1") -> dict[str, str]:
        return {
            "Content-Type": "image/jpeg",
            "X-Event-Id": event_id,
            "X-Camera-Id": "maarif-pilot",
            "X-Sensor-Id": "sensor-1",
            "X-Captured-At": "2026-12-07T20:15:00+00:00",
        }

    def test_detect_with_configured_minio_returns_202_and_persists_s3_key(self) -> None:
        fake_storage = _FakeCaptureStorage(configured=True)
        app = receiver.create_app(
            db_path=self.db_path,
            storage=fake_storage,
            start_publisher_thread=False,
        )
        jpeg = _make_jpeg_bytes()

        with TestClient(app) as client:
            response = client.post("/api/v1/detect", content=jpeg, headers=self._headers("evt-202"))

        self.assertEqual(response.status_code, 202)
        body = response.json()
        expected_key = "captures/maarif-pilot/evt-202.jpg"
        self.assertEqual(body["event_id"], "evt-202")
        self.assertEqual(body["s3_key"], expected_key)
        self.assertEqual(len(fake_storage.uploads), 1)

        with closing(sqlite3.connect(self.db_path)) as conn:
            row = conn.execute(
                "SELECT s3_key, metadata FROM passages WHERE id=?",
                ("evt-202",),
            ).fetchone()
        self.assertIsNotNone(row)
        self.assertEqual(row[0], expected_key)
        self.assertEqual(json.loads(row[1])["s3_key"], expected_key)

    def test_detect_without_minio_returns_202_and_null_s3_key(self) -> None:
        fake_storage = _FakeCaptureStorage(configured=False)
        app = receiver.create_app(
            db_path=self.db_path,
            storage=fake_storage,
            start_publisher_thread=False,
        )
        jpeg = _make_jpeg_bytes()

        with TestClient(app) as client:
            response = client.post("/api/v1/detect", content=jpeg, headers=self._headers("evt-no-minio"))

        self.assertEqual(response.status_code, 202)
        self.assertIsNone(response.json()["s3_key"])
        self.assertEqual(fake_storage.uploads, [])

    def test_detect_idempotency_avoids_double_upload_and_conflict_returns_409(self) -> None:
        fake_storage = _FakeCaptureStorage(configured=True)
        app = receiver.create_app(
            db_path=self.db_path,
            storage=fake_storage,
            start_publisher_thread=False,
        )
        jpeg_first = _make_jpeg_bytes(color=(180, 20, 20))
        jpeg_different = _make_jpeg_bytes(color=(20, 180, 20))

        with TestClient(app) as client:
            first = client.post("/api/v1/detect", content=jpeg_first, headers=self._headers("evt-idem"))
            replay = client.post("/api/v1/detect", content=jpeg_first, headers=self._headers("evt-idem"))
            conflict = client.post(
                "/api/v1/detect",
                content=jpeg_different,
                headers=self._headers("evt-idem"),
            )

        self.assertEqual(first.status_code, 202)
        self.assertEqual(replay.status_code, 202)
        self.assertEqual(replay.json()["s3_key"], "captures/maarif-pilot/evt-idem.jpg")
        self.assertEqual(conflict.status_code, 409)
        self.assertEqual(len(fake_storage.uploads), 1)

    def test_detect_minio_unavailable_returns_503_and_health_hides_secrets(self) -> None:
        failing_storage = _FakeCaptureStorage(
            configured=True,
            error=storage.IoTStorageError("MinIO unreachable"),
        )
        app = receiver.create_app(
            db_path=self.db_path,
            storage=failing_storage,
            start_publisher_thread=False,
        )

        with TestClient(app) as client:
            failed = client.post(
                "/api/v1/detect",
                content=_make_jpeg_bytes(),
                headers=self._headers("evt-503"),
            )
            health = client.get("/health")

        self.assertEqual(failed.status_code, 503)
        self.assertEqual(health.status_code, 200)
        health_payload = health.json()
        self.assertEqual(health_payload["status"], "ok")
        self.assertEqual(health_payload["service"], "iot-receiver")
        self.assertTrue(health_payload["minio_configured"])
        serialized_health = json.dumps(health_payload).lower()
        self.assertNotIn("secret", serialized_health)
        self.assertNotIn("password", serialized_health)
        self.assertNotIn("access_key", serialized_health)


if __name__ == "__main__":
    unittest.main()
