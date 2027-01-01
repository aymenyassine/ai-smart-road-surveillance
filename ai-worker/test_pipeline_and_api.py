"""Unit tests for the inference pipeline and FastAPI HTTP endpoints."""

from __future__ import annotations

import io
import asyncio
import unittest
from unittest import mock
from unittest.mock import patch

from PIL import Image

from app.backend_client import (
    AlertSummaryResult,
    DetectionIngestionPayload,
    DetectionIngestionResult,
)
from app.minio_storage import CaptureStorageError
from app.models import (
    BoundingBox,
    DetectorResult,
    MakeModelPrediction,
    OcrPrediction,
    PlateDetection,
    VehicleDetection,
)
from app.pipeline import (
    BackendNotConfiguredError,
    InferencePipeline,
    InvalidJpegError,
    crop_region,
    resolve_captured_at,
    resolve_event_id,
    validate_identifier,
    validate_jpeg_bytes,
)

try:
    from fastapi.testclient import TestClient
    from starlette.requests import Request
    from app.config import Settings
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


def _make_png_bytes(width: int = 32, height: int = 32) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), color=(10, 20, 30)).save(buffer, format="PNG")
    return buffer.getvalue()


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
    def __init__(self) -> None:
        self.payloads: list[DetectionIngestionPayload] = []
        self._seen_event_ids: set[str] = set()

    def send_detection(
        self,
        payload: DetectionIngestionPayload,
    ) -> DetectionIngestionResult:
        self.payloads.append(payload)
        duplicate = payload.event_id in self._seen_event_ids
        self._seen_event_ids.add(payload.event_id)
        return DetectionIngestionResult(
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
                created_at="2026-12-07T10:00:01Z",
            ),
        )


class _FakeStorage:
    def __init__(self, should_fail: bool = False) -> None:
        self.should_fail = should_fail
        self.uploads: list[tuple[str, str, int]] = []

    def upload_capture(self, camera_id: str, event_id: str, jpeg_bytes: bytes) -> str:
        if self.should_fail:
            raise CaptureStorageError("MinIO indisponible")
        self.uploads.append((camera_id, event_id, len(jpeg_bytes)))
        return f"captures/{camera_id}/{event_id}.jpg"


class PipelineHelpersAndOrchestrationTests(unittest.TestCase):
    def test_validate_identifier_and_resolve_event_id(self) -> None:
        self.assertEqual(validate_identifier(" cam_maarif-1 ", "camera_id"), "cam_maarif-1")
        with self.assertRaises(ValueError):
            validate_identifier("../escape", "camera_id")
        with self.assertRaises(ValueError):
            validate_identifier("", "camera_id")

        self.assertEqual(resolve_event_id("evt-001"), "evt-001")
        generated = resolve_event_id(None)
        self.assertEqual(len(generated), 32)
        self.assertEqual(validate_identifier(generated, "event_id"), generated)

    def test_resolve_captured_at_valid_default_and_invalid(self) -> None:
        self.assertEqual(
            resolve_captured_at("2026-12-07T10:00:00Z"),
            "2026-12-07T10:00:00Z",
        )
        auto_ts = resolve_captured_at(None)
        self.assertTrue(auto_ts.endswith("Z"))

        with self.assertRaises(ValueError):
            resolve_captured_at("not-a-date")

    def test_validate_jpeg_bytes_valid_and_error_cases(self) -> None:
        valid_jpeg = _make_jpeg_bytes(64, 48)
        self.assertEqual(validate_jpeg_bytes(valid_jpeg), (64, 48))

        with self.assertRaises(InvalidJpegError):
            validate_jpeg_bytes(b"")

        with self.assertRaises(InvalidJpegError):
            validate_jpeg_bytes(_make_png_bytes())

        with self.assertRaises(InvalidJpegError):
            validate_jpeg_bytes(valid_jpeg, max_bytes=len(valid_jpeg) - 1)

    def test_crop_region(self) -> None:
        image = Image.new("RGB", (100, 80), color=(0, 128, 255))
        self.assertIs(crop_region(image, None), image)

        cropped = crop_region(image, BoundingBox(x1=10, y1=20, x2=60, y2=50))
        self.assertEqual(cropped.size, (50, 30))  # type: ignore[attr-defined]

        # Out-of-bounds zero-area box falls back to full image.
        fallback = crop_region(image, BoundingBox(x1=150, y1=150, x2=200, y2=200))
        self.assertIs(fallback, image)

    def test_pipeline_analyze_jpeg_propagates_make_model_and_handles_idempotent_replay(
        self,
    ) -> None:
        backend_client = _FakeBackendClient()
        pipeline = InferencePipeline(
            detector=_FakeDetector(),
            color_estimator=_FakeColorEstimator(),
            vehicle_classifier=_FakeVehicleClassifier(),
            ocr_engine=_FakeOcrEngine(),
            backend_client=backend_client,  # type: ignore[arg-type]
        )
        jpeg_bytes = _make_jpeg_bytes()

        first = pipeline.analyze_jpeg(
            jpeg_bytes=jpeg_bytes,
            camera_id="maarif-cam-01",
            image_s3_key="captures/maarif-cam-01/evt-same-42.jpg",
            event_id="evt-same-42",
            captured_at="2026-12-07T10:00:00Z",
            send_to_backend=True,
        )
        self.assertEqual(first.event_id, "evt-same-42")
        self.assertIsNotNone(first.backend_result)
        assert first.backend_result is not None
        self.assertFalse(first.backend_result.duplicate)

        self.assertEqual(len(backend_client.payloads), 1)
        sent = backend_client.payloads[0]
        self.assertEqual(sent.event_id, "evt-same-42")
        self.assertEqual(sent.marque_ia, "Dacia")
        self.assertEqual(sent.modele_ia, "Sandero")
        self.assertAlmostEqual(sent.confiance_marque or 0.0, 0.89)
        self.assertEqual(sent.matricule_lu, "48021|ب|6")
        self.assertEqual(sent.categorie_ia, "VOITURE")
        self.assertEqual(sent.couleur_ia, "ROUGE")

        replay = pipeline.analyze_jpeg(
            jpeg_bytes=jpeg_bytes,
            camera_id="maarif-cam-01",
            image_s3_key="captures/maarif-cam-01/evt-same-42.jpg",
            event_id="evt-same-42",
            captured_at="2026-12-07T10:00:00Z",
            send_to_backend=True,
        )
        self.assertEqual(replay.event_id, "evt-same-42")
        assert replay.backend_result is not None
        self.assertTrue(replay.backend_result.duplicate)
        self.assertEqual(len(backend_client.payloads), 2)
        self.assertEqual(backend_client.payloads[1].event_id, "evt-same-42")

    def test_pipeline_send_to_backend_false_and_missing_client(self) -> None:
        pipeline = InferencePipeline(
            detector=_FakeDetector(),
            color_estimator=_FakeColorEstimator(),
            vehicle_classifier=_FakeVehicleClassifier(),
            ocr_engine=_FakeOcrEngine(),
            backend_client=None,
        )
        jpeg_bytes = _make_jpeg_bytes()

        result = pipeline.analyze_jpeg(
            jpeg_bytes=jpeg_bytes,
            camera_id="maarif-cam-02",
            image_s3_key="captures/maarif-cam-02/evt-local.jpg",
            event_id="evt-local",
            send_to_backend=False,
        )
        self.assertIsNone(result.backend_result)
        self.assertEqual(result.analysis.marque_ia, "Dacia")
        self.assertEqual(result.analysis.modele_ia, "Sandero")

        with self.assertRaises(BackendNotConfiguredError):
            pipeline.analyze_jpeg(
                jpeg_bytes=jpeg_bytes,
                camera_id="maarif-cam-02",
                image_s3_key="captures/maarif-cam-02/evt-local.jpg",
                event_id="evt-local",
                send_to_backend=True,
            )

    def test_pipeline_retries_empty_ocr_once_and_sends_only_the_final_detection(self) -> None:
        no_plate = OcrPrediction(matricule_lu=None, confidence=None)
        recovered = OcrPrediction(matricule_lu="48021|ب|6", confidence=0.95)
        for retry_result in (recovered, no_plate):
            with self.subTest(retry_result=retry_result):
                backend_client = _FakeBackendClient()
                ocr = mock.Mock(spec=_FakeOcrEngine)
                ocr.read_plate.side_effect = [no_plate, retry_result]
                pipeline = InferencePipeline(
                    detector=_FakeDetector(),
                    color_estimator=_FakeColorEstimator(),
                    vehicle_classifier=_FakeVehicleClassifier(),
                    ocr_engine=ocr,
                    moroccan_ocr_engine=ocr,
                    backend_client=backend_client,
                )
                result = pipeline.analyze_jpeg(
                    jpeg_bytes=_make_jpeg_bytes(),
                    camera_id="maarif-pilot",
                    image_s3_key="captures/maarif-pilot/evt-ocr-retry.jpg",
                    event_id="evt-ocr-retry",
                    send_to_backend=True,
                )
                self.assertEqual(result.analysis.matricule_lu, retry_result.matricule_lu)
                self.assertEqual(ocr.read_plate.call_count, 2)
                first_crop, second_crop = (
                    call.args[0] for call in ocr.read_plate.call_args_list
                )
                self.assertNotEqual(first_crop.size, second_crop.size)
                self.assertEqual(len(backend_client.payloads), 1)
                self.assertEqual(backend_client.payloads[0].event_id, "evt-ocr-retry")
                self.assertEqual(
                    backend_client.payloads[0].matricule_lu, retry_result.matricule_lu
                )

    def test_fallback_ocr_pads_and_upscales_small_plate_crop(self) -> None:
        seen_crops: list[Image.Image] = []

        class _RecordingFallbackOcr:
            def read_plate(self, plate_image: object) -> OcrPrediction:
                assert isinstance(plate_image, Image.Image)
                seen_crops.append(plate_image)
                return OcrPrediction(matricule_lu="PFA-123", confidence=0.88)

        class _UncertainMoroccanOcr:
            def read_plate(self, _plate_image: object) -> OcrPrediction:
                return OcrPrediction(matricule_lu=None, confidence=None)

        pipeline = InferencePipeline(
            detector=_FakeDetector(),
            color_estimator=_FakeColorEstimator(),
            vehicle_classifier=_FakeVehicleClassifier(),
            ocr_engine=_RecordingFallbackOcr(),
            moroccan_ocr_engine=_UncertainMoroccanOcr(),
        )
        # _FakeDetector plate bbox is [20, 35, 55, 48] => 35x13 (height < 80)
        # Upscaled 2x -> 70x26, then +12px white padding on each side -> 94x50
        result = pipeline.analyze_jpeg(
            jpeg_bytes=_make_jpeg_bytes(80, 60),
            camera_id="cam-north",
            image_s3_key="captures/cam-north/evt.jpg",
        )
        self.assertEqual(result.analysis.matricule_lu, "PFA-123")
        self.assertEqual(len(seen_crops), 1)
        self.assertEqual(seen_crops[0].size, (94, 50))
        self.assertEqual(seen_crops[0].getpixel((0, 0)), (255, 255, 255))

    def test_resolves_vehicle_category_from_high_confidence_make_model(self) -> None:
        from app.pipeline import _resolve_vehicle_category

        yolo_truck = VehicleDetection(
            categorie_ia="CAMION",
            confidence=0.43,
            bbox=BoundingBox(0, 0, 100, 100),
        )
        bmw_high = MakeModelPrediction(
            marque_ia="BMW",
            modele_ia="3 Series Sedan 2012",
            confidence=0.99,
        )
        bmw_low = MakeModelPrediction(
            marque_ia="BMW",
            modele_ia="3 Series Sedan 2012",
            confidence=0.45,
        )
        sprinter_high = MakeModelPrediction(
            marque_ia="Mercedes-Benz",
            modele_ia="Sprinter Van 2012",
            confidence=0.99,
        )
        self.assertEqual(_resolve_vehicle_category(yolo_truck, bmw_high).categorie_ia, "VOITURE")
        self.assertEqual(_resolve_vehicle_category(yolo_truck, bmw_low).categorie_ia, "CAMION")
        self.assertEqual(_resolve_vehicle_category(yolo_truck, sprinter_high).categorie_ia, "CAMION")


@unittest.skipUnless(HAS_FASTAPI, "fastapi non installé sur l'hôte")
class FastApiEndpointTests(unittest.TestCase):
    def _build_client(
        self,
        *,
        max_upload_bytes: int = 5 * 1024 * 1024,
        storage_fails: bool = False,
    ) -> TestClient:
        app_settings = Settings(
            minio_secret_key="SUPER_SECRET_MINIO_VALUE",
            keycloak_ai_worker_client_secret="SUPER_SECRET_KC_VALUE",
            max_upload_bytes=max_upload_bytes,
        )
        pipeline = InferencePipeline(
            detector=_FakeDetector(),
            color_estimator=_FakeColorEstimator(),
            vehicle_classifier=_FakeVehicleClassifier(),
            ocr_engine=_FakeOcrEngine(),
            backend_client=_FakeBackendClient(),  # type: ignore[arg-type]
            max_upload_bytes=max_upload_bytes,
        )
        storage = _FakeStorage(should_fail=storage_fails)
        application = create_app(
            app_settings=app_settings,
            pipeline=pipeline,
            capture_storage=storage,
        )
        return TestClient(application)

    def test_health_exposes_three_model_booleans_and_zero_secrets(self) -> None:
        client = self._build_client()
        response = client.get("/health")
        self.assertEqual(response.status_code, 200)
        body_text = response.text
        self.assertNotIn("SUPER_SECRET_MINIO_VALUE", body_text)
        self.assertNotIn("SUPER_SECRET_KC_VALUE", body_text)

        payload = response.json()
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["service"], "ai-worker")
        self.assertIs(payload["vehicle_model_loaded"], True)
        self.assertIs(payload["plate_model_loaded"], True)
        self.assertIs(payload["classifier_model_loaded"], True)

    def test_analyze_endpoint_200_400_413_and_503(self) -> None:
        jpeg_bytes = _make_jpeg_bytes()

        client = self._build_client()
        ok_resp = client.post(
            "/api/v1/analyze",
            data={
                "camera_id": "maarif-cam-01",
                "event_id": "evt-http-001",
                "captured_at": "2026-12-07T10:00:00Z",
                "send_to_backend": "true",
            },
            files={"file": ("capture.jpg", jpeg_bytes, "image/jpeg")},
        )
        self.assertEqual(ok_resp.status_code, 200)
        ok_body = ok_resp.json()
        self.assertEqual(ok_body["event_id"], "evt-http-001")
        self.assertEqual(ok_body["image_s3_key"], "captures/maarif-cam-01/evt-http-001.jpg")
        self.assertEqual(ok_body["analysis"]["marque_ia"], "Dacia")
        self.assertEqual(ok_body["analysis"]["modele_ia"], "Sandero")
        self.assertEqual(ok_body["backend"]["detection_id"], 101)

        bad_resp = client.post(
            "/api/v1/analyze",
            data={"camera_id": "maarif-cam-01", "send_to_backend": "false"},
            files={"file": ("bad.jpg", _make_png_bytes(), "image/jpeg")},
        )
        self.assertEqual(bad_resp.status_code, 400)

        small_limit_client = self._build_client(max_upload_bytes=len(jpeg_bytes) - 10)
        too_large_resp = small_limit_client.post(
            "/api/v1/analyze",
            data={"camera_id": "maarif-cam-01", "send_to_backend": "false"},
            files={"file": ("capture.jpg", jpeg_bytes, "image/jpeg")},
        )
        self.assertEqual(too_large_resp.status_code, 413)

        unavailable_client = self._build_client(storage_fails=True)
        storage_err_resp = unavailable_client.post(
            "/api/v1/analyze",
            data={"camera_id": "maarif-cam-01", "send_to_backend": "false"},
            files={"file": ("capture.jpg", jpeg_bytes, "image/jpeg")},
        )
        self.assertEqual(storage_err_resp.status_code, 503)

    def _mjpeg_response(
        self,
        client: TestClient,
        camera_id: str,
        *,
        disconnected: bool = False,
    ):
        app = client.app
        route = next(
            route
            for route in app.routes
            if getattr(route, "path", None) == "/api/v1/stream/{camera_id}"
        )

        async def receive() -> dict[str, object]:
            if disconnected:
                return {"type": "http.disconnect"}
            return {"type": "http.request", "body": b"", "more_body": False}

        request = Request(
            {
                "type": "http",
                "method": "GET",
                "path": f"/api/v1/stream/{camera_id}",
                "headers": [],
                "query_string": b"",
                "server": ("test", 80),
                "client": ("test", 1234),
                "scheme": "http",
                "http_version": "1.1",
                "root_path": "",
                "app": app,
            },
            receive=receive,
        )
        return asyncio.run(route.endpoint(camera_id, request))

    def test_live_stream_is_mjpeg_and_contains_latest_jpeg(self) -> None:
        jpeg_bytes = _make_jpeg_bytes()
        client = self._build_client()
        uploaded = client.post(
            "/api/v1/stream/cam-1/frame",
            content=jpeg_bytes,
            headers={"Content-Type": "image/jpeg"},
        )
        self.assertEqual(uploaded.status_code, 202)

        response = self._mjpeg_response(client, "cam-1")
        self.assertIn("multipart/x-mixed-replace", response.media_type or "")
        first_frame = asyncio.run(response.body_iterator.__anext__())
        self.assertIn(b"Content-Type: image/jpeg", first_frame)
        self.assertIn(jpeg_bytes, first_frame)
        asyncio.run(response.body_iterator.aclose())

    def test_live_stream_stops_on_client_disconnect_and_allows_frontend_cors(self) -> None:
        jpeg_bytes = _make_jpeg_bytes()
        client = self._build_client()
        uploaded = client.post(
            "/api/v1/stream/cam-disc/frame",
            content=jpeg_bytes,
            headers={"Content-Type": "image/jpeg"},
        )
        self.assertEqual(uploaded.status_code, 202)

        # Already-disconnected client gets zero frames and generator terminates immediately.
        disconnected_response = self._mjpeg_response(client, "cam-disc", disconnected=True)
        with self.assertRaises(StopAsyncIteration):
            asyncio.run(disconnected_response.body_iterator.__anext__())

        # Client disconnecting after the first frame exits cleanly after the next event/timeout.
        async def _consume_then_disconnect() -> list[bytes]:
            app = client.app
            route = next(
                r for r in app.routes if getattr(r, "path", None) == "/api/v1/stream/{camera_id}"
            )
            state = {"disconnected": False}

            async def receive() -> dict[str, object]:
                if state["disconnected"]:
                    return {"type": "http.disconnect"}
                return {"type": "http.request", "body": b"", "more_body": False}

            request = Request(
                {
                    "type": "http",
                    "method": "GET",
                    "path": "/api/v1/stream/cam-disc",
                    "headers": [],
                    "query_string": b"",
                    "server": ("test", 80),
                    "client": ("test", 1234),
                    "scheme": "http",
                    "http_version": "1.1",
                    "root_path": "",
                    "app": app,
                },
                receive=receive,
            )
            stream_response = await route.endpoint("cam-disc", request)
            frames: list[bytes] = []
            async for chunk in stream_response.body_iterator:
                frames.append(chunk)
                state["disconnected"] = True
                app.state.frame_events["cam-disc"].set()
            return frames

        received_frames = asyncio.run(_consume_then_disconnect())
        self.assertEqual(len(received_frames), 1)
        self.assertIn(jpeg_bytes, received_frames[0])

        # CORS allows direct frontend access from localhost:5173 and 127.0.0.1:5173.
        for origin in ("http://localhost:5173", "http://127.0.0.1:5173"):
            cors_resp = client.get("/api/v1/stream", headers={"Origin": origin})
            self.assertEqual(cors_resp.status_code, 200)
            self.assertEqual(cors_resp.headers.get("access-control-allow-origin"), origin)

    def test_live_stream_limits_cadence_camera_ids_and_frame_size(self) -> None:
        jpeg_bytes = _make_jpeg_bytes()
        headers = {"Content-Type": "image/jpeg"}
        client = self._build_client()

        with patch("app.main.monotonic", return_value=100.0):
            first_frame = client.post(
                "/api/v1/stream/cam-rate/frame", content=jpeg_bytes, headers=headers
            )
            throttled_frame = client.post(
                "/api/v1/stream/cam-rate/frame", content=jpeg_bytes, headers=headers
            )
        self.assertEqual(first_frame.status_code, 202)
        self.assertEqual(throttled_frame.status_code, 429)

        capped_client = self._build_client()
        for index in range(16):
            with patch("app.main.monotonic", return_value=100.0 + index):
                response = capped_client.post(
                    f"/api/v1/stream/cam-{index:02d}/frame",
                    content=jpeg_bytes,
                    headers=headers,
                )
            self.assertEqual(response.status_code, 202)
        with patch("app.main.monotonic", return_value=116.0):
            overflow = capped_client.post(
                "/api/v1/stream/cam-overflow/frame", content=jpeg_bytes, headers=headers
            )
            self.assertEqual(overflow.status_code, 202)
            listed = capped_client.get("/api/v1/stream")
        self.assertEqual(listed.status_code, 200)
        cameras = listed.json()["cameras"]
        self.assertEqual(len(cameras), 16)
        self.assertNotIn("cam-00", cameras)
        self.assertIn("cam-overflow", cameras)

        oversized_client = self._build_client()
        oversized_frame = oversized_client.post(
            "/api/v1/stream/cam-large/frame",
            content=b"x" * (1024 * 1024 + 1),
            headers=headers,
        )
        self.assertEqual(oversized_frame.status_code, 413)

    def test_live_stream_lists_active_cameras_and_evicts_stale_cameras(self) -> None:
        jpeg_bytes = _make_jpeg_bytes()
        headers = {"Content-Type": "image/jpeg"}
        client = self._build_client()

        # Opening MJPEG on an inactive camera must not fail with 429 or pollute GET /api/v1/stream.
        inactive_stream = self._mjpeg_response(client, "cam-unpushed")
        asyncio.run(inactive_stream.body_iterator.aclose())
        empty_list = client.get("/api/v1/stream")
        self.assertEqual(empty_list.status_code, 200)
        self.assertEqual(empty_list.json(), {"cameras": []})

        with patch("app.main.monotonic", return_value=100.0):
            for cam_id in ("west", "cam-1", "north", "camera-uuid-123"):
                resp = client.post(
                    f"/api/v1/stream/{cam_id}/frame",
                    content=jpeg_bytes,
                    headers=headers,
                )
                self.assertEqual(resp.status_code, 202)

        with patch("app.main.monotonic", return_value=105.0):
            active_list = client.get("/api/v1/stream")
        self.assertEqual(active_list.status_code, 200)
        self.assertEqual(
            active_list.json(),
            {"cameras": ["cam-1", "camera-uuid-123", "north", "west"]},
        )

        # Past LIVE_CAMERA_STALE_SECONDS (30s), stale cameras are excluded and evicted on new push.
        with patch("app.main.monotonic", return_value=135.0):
            stale_list = client.get("/api/v1/stream")
            self.assertEqual(stale_list.status_code, 200)
            self.assertEqual(stale_list.json(), {"cameras": []})

            for index in range(12):
                resp = client.post(
                    f"/api/v1/stream/fresh-{index:02d}/frame",
                    content=jpeg_bytes,
                    headers=headers,
                )
                self.assertEqual(resp.status_code, 202)
            # Trigger eviction at capacity (4 stale + 1 frameless + 12 fresh >= 16).
            resp = client.post(
                "/api/v1/stream/fresh-12/frame",
                content=jpeg_bytes,
                headers=headers,
            )
            self.assertEqual(resp.status_code, 202)
            refreshed_list = client.get("/api/v1/stream")
        self.assertEqual(refreshed_list.status_code, 200)
        self.assertEqual(
            refreshed_list.json(),
            {"cameras": [*(f"fresh-{index:02d}" for index in range(13))]},
        )

    def test_stream_frame_endpoint_validates_content_type_size_and_jpeg(self) -> None:
        jpeg_bytes = _make_jpeg_bytes()
        client = self._build_client()

        ok_resp = client.post(
            "/api/v1/stream/maarif-cam-01/frame",
            content=jpeg_bytes,
            headers={"Content-Type": "image/jpeg"},
        )
        self.assertEqual(ok_resp.status_code, 202)
        self.assertEqual(ok_resp.json(), {"camera_id": "maarif-cam-01", "bytes": len(jpeg_bytes)})

        bad_ct_resp = client.post(
            "/api/v1/stream/maarif-cam-01/frame",
            content=jpeg_bytes,
            headers={"Content-Type": "text/plain"},
        )
        self.assertEqual(bad_ct_resp.status_code, 400)

        bad_jpeg_resp = client.post(
            "/api/v1/stream/camera-bad-jpeg/frame",
            content=_make_png_bytes(),
            headers={"Content-Type": "image/jpeg"},
        )
        self.assertEqual(bad_jpeg_resp.status_code, 400)

        empty_resp = client.post(
            "/api/v1/stream/camera-empty/frame",
            content=b"",
            headers={"Content-Type": "image/jpeg"},
        )
        self.assertEqual(empty_resp.status_code, 400)

        small_limit_client = self._build_client(max_upload_bytes=len(jpeg_bytes) - 10)
        too_large_resp = small_limit_client.post(
            "/api/v1/stream/maarif-cam-01/frame",
            content=jpeg_bytes,
            headers={"Content-Type": "image/jpeg"},
        )
        self.assertEqual(too_large_resp.status_code, 413)


if __name__ == "__main__":
    unittest.main()
