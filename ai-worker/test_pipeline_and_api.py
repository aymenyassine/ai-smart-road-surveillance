"""Unit tests for the inference pipeline and FastAPI HTTP endpoints."""

from __future__ import annotations

import io
import unittest
from unittest import mock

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
            "/api/v1/stream/maarif-cam-01/frame",
            content=_make_png_bytes(),
            headers={"Content-Type": "image/jpeg"},
        )
        self.assertEqual(bad_jpeg_resp.status_code, 400)

        empty_resp = client.post(
            "/api/v1/stream/maarif-cam-01/frame",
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
