"""Unit tests for vehicle classifier, RapidOCR engine and MinIO capture storage."""

from __future__ import annotations

import json
import math
from pathlib import Path
import tempfile
import unittest

from PIL import Image

from app.minio_storage import (
    CaptureStorageError,
    CaptureStorageNotConfiguredError,
    MinioCaptureStorage,
    build_capture_object_key,
)
from app.models import MakeModelPrediction, OcrPrediction
from app.ocr_engine import (
    MAX_PLATE_LENGTH,
    RapidOcrEngine,
    clamp_confidence,
    normalize_plate,
    parse_rapidocr_result,
)
from app.vehicle_classifier import (
    VehicleClassifier,
    load_classifier_labels,
    select_make_model,
    softmax,
    to_probabilities,
)


class _RecordingMinioClient:
    def __init__(self, should_fail: bool = False) -> None:
        self.should_fail = should_fail
        self.calls: list[dict[str, object]] = []

    def put_object(
        self,
        bucket_name: str,
        object_name: str,
        data: object,
        length: int,
        content_type: str,
    ) -> None:
        if self.should_fail:
            raise RuntimeError("simulated minio outage")
        payload = data.read()  # type: ignore[attr-defined]
        self.calls.append(
            {
                "bucket": bucket_name,
                "object_key": object_name,
                "length": length,
                "content_type": content_type,
                "payload": payload,
            }
        )


class VehicleClassifierTests(unittest.TestCase):
    def test_load_classifier_labels_supported_formats_and_missing_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            base = Path(tmpdir)

            pipe_path = base / "labels_pipe.json"
            pipe_path.write_text(
                json.dumps({"0": "Dacia|Sandero", "1": "Peugeot | 208"}),
                encoding="utf-8",
            )
            self.assertEqual(
                load_classifier_labels(pipe_path),
                {0: ("Dacia", "Sandero"), 1: ("Peugeot", "208")},
            )

            obj_path = base / "labels_obj.json"
            obj_path.write_text(
                json.dumps(
                    {
                        "0": {"marque": "Hyundai", "modele": "Tucson"},
                        "bad": {"marque": "X", "modele": "Y"},
                    }
                ),
                encoding="utf-8",
            )
            self.assertEqual(
                load_classifier_labels(obj_path),
                {0: ("Hyundai", "Tucson")},
            )

            list_path = base / "labels_list.json"
            list_path.write_text(
                json.dumps(["Renault|Clio", {"marque": "Volkswagen", "modele": "Golf"}]),
                encoding="utf-8",
            )
            self.assertEqual(
                load_classifier_labels(list_path),
                {0: ("Renault", "Clio"), 1: ("Volkswagen", "Golf")},
            )

            self.assertEqual(load_classifier_labels(base / "missing.json"), {})

    def test_softmax_numerical_stability_and_empty(self) -> None:
        self.assertEqual(softmax([]), [])

        probs = softmax([1000.0, 1001.0, 999.0])
        self.assertEqual(len(probs), 3)
        self.assertTrue(all(math.isfinite(p) and 0.0 < p < 1.0 for p in probs))
        self.assertAlmostEqual(sum(probs), 1.0, places=6)
        self.assertGreater(probs[1], probs[0])
        self.assertGreater(probs[0], probs[2])

    def test_to_probabilities_distinguishes_probabilities_and_logits(self) -> None:
        self.assertEqual(to_probabilities([]), [])

        already_probs = [0.2, 0.75, 0.05]
        self.assertEqual(to_probabilities(already_probs), already_probs)

        logits = [3.0, 1.0, 0.0]
        converted = to_probabilities(logits)
        self.assertAlmostEqual(sum(converted), 1.0, places=6)
        self.assertAlmostEqual(converted[0], softmax(logits)[0], places=6)

    def test_select_make_model_threshold_and_unknown_index(self) -> None:
        labels = {0: ("Dacia", "Logan"), 1: ("Renault", "Clio")}

        above = select_make_model([0.15, 0.85], labels, conf_threshold=0.60)
        self.assertEqual(
            above,
            MakeModelPrediction(marque_ia="Renault", modele_ia="Clio", confidence=0.85),
        )

        below = select_make_model([0.45, 0.55], labels, conf_threshold=0.60)
        self.assertIsNone(below)

        unknown_idx = select_make_model([0.05, 0.05, 0.90], labels, conf_threshold=0.60)
        self.assertIsNone(unknown_idx)

    def test_vehicle_classifier_without_onnx_model(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            classifier = VehicleClassifier(models_dir=Path(tmpdir))
            self.assertFalse(classifier.is_loaded)
            img = Image.new("RGB", (64, 64), color=(200, 200, 200))
            self.assertIsNone(classifier.classify(img))

    def test_vehicle_classifier_rejects_path_traversal(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            base = Path(tmpdir)
            for bad_name in ("../escape.onnx", "../../etc/passwd", "/etc/passwd", ""):
                with self.subTest(model_filename=bad_name):
                    with self.assertRaises(ValueError):
                        VehicleClassifier(models_dir=base, model_filename=bad_name)
                with self.subTest(labels_filename=bad_name):
                    with self.assertRaises(ValueError):
                        VehicleClassifier(models_dir=base, labels_filename=bad_name)


class OcrEngineTests(unittest.TestCase):
    def test_normalize_plate_moroccan_arabic_synthetic_empty_and_truncation(self) -> None:
        self.assertEqual(normalize_plate("48021 | ب | 6"), "48021|ب|6")
        self.assertEqual(normalize_plate("٤٨٠٢١ ب ٦"), "48021|ب|6")
        self.assertEqual(normalize_plate("pfa-001"), "PFA-001")
        self.assertIsNone(normalize_plate(""))
        self.assertIsNone(normalize_plate("   !!!   "))
        self.assertIsNone(normalize_plate(None))

        very_long = "AB" * 30
        truncated = normalize_plate(very_long)
        self.assertIsNotNone(truncated)
        self.assertLessEqual(len(truncated or ""), MAX_PLATE_LENGTH)

    def test_clamp_confidence_bounds_and_percentage_scaling(self) -> None:
        self.assertAlmostEqual(clamp_confidence(0.85) or 0.0, 0.85)
        self.assertAlmostEqual(clamp_confidence(85.0) or 0.0, 0.85)
        self.assertEqual(clamp_confidence(-5.0), 0.0)
        self.assertEqual(clamp_confidence(150.0), 1.0)
        self.assertIsNone(clamp_confidence(None))
        self.assertIsNone(clamp_confidence(float("nan")))

    def test_parse_rapidocr_result_empty_and_best_candidate(self) -> None:
        self.assertEqual(parse_rapidocr_result(None), OcrPrediction(None, None))
        self.assertEqual(parse_rapidocr_result([]), OcrPrediction(None, None))
        self.assertEqual(parse_rapidocr_result([None, None]), OcrPrediction(None, None))

        raw_result = (
            [
                ([[0, 0], [10, 0], [10, 10], [0, 10]], "pfa-001", 0.62),
                ([[0, 0], [10, 0], [10, 10], [0, 10]], "48021 | ب | 6", 0.94),
                ([[0, 0], [10, 0], [10, 10], [0, 10]], "???", 0.99),
            ],
            [0.01, 0.01, 0.01],
        )
        self.assertEqual(
            parse_rapidocr_result(raw_result),
            OcrPrediction(matricule_lu="48021|ب|6", confidence=0.94),
        )

    def test_rapid_ocr_engine_with_injectable_recognizer(self) -> None:
        def fake_recognizer(_image: object) -> object:
            return ([(None, "pfa-204", 91.5)], None)

        engine = RapidOcrEngine(recognizer=fake_recognizer)
        self.assertEqual(engine.read_plate(None), OcrPrediction(None, None))
        self.assertEqual(
            engine.read_plate(Image.new("RGB", (60, 20), color=(255, 255, 255))),
            OcrPrediction(matricule_lu="PFA-204", confidence=0.915),
        )

        failing_engine = RapidOcrEngine(
            recognizer=lambda _img: (_ for _ in ()).throw(RuntimeError("ocr boom"))
        )
        self.assertEqual(
            failing_engine.read_plate(Image.new("RGB", (60, 20))),
            OcrPrediction(None, None),
        )


class MinioStorageTests(unittest.TestCase):
    def test_build_capture_object_key_valid_and_rejects_unsafe_inputs(self) -> None:
        self.assertEqual(
            build_capture_object_key("cam_maarif-01", "evt-2026_001"),
            "captures/cam_maarif-01/evt-2026_001.jpg",
        )
        for bad_cam, bad_evt in [
            ("../etc", "evt-1"),
            ("cam-1", "../../secret"),
            ("cam 1", "evt-1"),
            ("cam-1", "evt 1"),
            ("", "evt-1"),
            ("cam-1", ""),
        ]:
            with self.subTest(camera_id=bad_cam, event_id=bad_evt):
                with self.assertRaises(ValueError):
                    build_capture_object_key(bad_cam, bad_evt)

    def test_is_configured_and_secret_safe_repr(self) -> None:
        unconfigured_empty = MinioCaptureStorage(
            endpoint="minio:9000",
            access_key="minio-user",
            secret_key="",
        )
        self.assertFalse(unconfigured_empty.is_configured)

        unconfigured_placeholder = MinioCaptureStorage(
            endpoint="minio:9000",
            access_key="minio-user",
            secret_key="CHANGE_ME_MINIO_SECRET",
        )
        self.assertFalse(unconfigured_placeholder.is_configured)

        configured = MinioCaptureStorage(
            endpoint="minio:9000",
            access_key="MY_ACCESS_KEY_999",
            secret_key="MY_SECRET_KEY_888",
        )
        self.assertTrue(configured.is_configured)
        rendered = repr(configured)
        self.assertNotIn("MY_ACCESS_KEY_999", rendered)
        self.assertNotIn("MY_SECRET_KEY_888", rendered)

    def test_upload_capture_success_failure_and_not_configured(self) -> None:
        fake_client = _RecordingMinioClient()
        storage = MinioCaptureStorage(
            endpoint="minio:9000",
            access_key="test-access",
            secret_key="test-secret",
            bucket="smartroad-captures",
            client=fake_client,
        )
        payload = b"\xff\xd8\xff\xe0test-jpeg-bytes"
        key = storage.upload_capture("maarif-cam-01", "evt-123", payload)
        self.assertEqual(key, "captures/maarif-cam-01/evt-123.jpg")
        self.assertEqual(len(fake_client.calls), 1)
        self.assertEqual(fake_client.calls[0]["bucket"], "smartroad-captures")
        self.assertEqual(fake_client.calls[0]["object_key"], key)
        self.assertEqual(fake_client.calls[0]["content_type"], "image/jpeg")
        self.assertEqual(fake_client.calls[0]["length"], len(payload))
        self.assertEqual(fake_client.calls[0]["payload"], payload)

        failing_storage = MinioCaptureStorage(
            endpoint="minio:9000",
            access_key="test-access",
            secret_key="test-secret",
            bucket="smartroad-captures",
            client=_RecordingMinioClient(should_fail=True),
        )
        with self.assertRaises(CaptureStorageError):
            failing_storage.upload_capture("maarif-cam-01", "evt-124", payload)

        unconfigured_storage = MinioCaptureStorage(
            endpoint="minio:9000",
            access_key="",
            secret_key="",
        )
        with self.assertRaises(CaptureStorageNotConfiguredError):
            unconfigured_storage.upload_capture("maarif-cam-01", "evt-125", payload)

    def test_timeout_seconds_validation(self) -> None:
        for bad_timeout in (0, 0.0, -1.5, float("nan"), float("inf"), True):
            with self.subTest(timeout_seconds=bad_timeout):
                with self.assertRaises(ValueError):
                    MinioCaptureStorage(
                        endpoint="minio:9000",
                        access_key="test-access",
                        secret_key="test-secret",
                        timeout_seconds=bad_timeout,  # type: ignore[arg-type]
                    )

        storage = MinioCaptureStorage(
            endpoint="minio:9000",
            access_key="test-access",
            secret_key="test-secret",
            timeout_seconds=3.5,
        )
        self.assertTrue(storage.is_configured)


if __name__ == "__main__":
    unittest.main()
