"""Unit tests for training.evaluate_pipeline metrics, manifest loading, and offline evaluation."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from app.backend_client import DetectionIngestionPayload, DetectionIngestionResult
from app.models import (
    BoundingBox,
    DetectorResult,
    MakeModelPrediction,
    OcrPrediction,
    PlateDetection,
    VehicleDetection,
)
from app.pipeline import InferencePipeline
from training.common import TrainingConfigError, TrainingSecurityError
from training.evaluate_pipeline import (
    DetectionSample,
    compute_ap50,
    compute_classification_metrics,
    compute_detection_metrics,
    compute_latency_stats,
    compute_ocr_metrics,
    evaluate_ground_truth_manifest,
    export_evaluation_reports,
    levenshtein_distance,
    load_ground_truth_manifest,
    render_markdown_report,
)


def _write_test_jpeg(path: Path, color: tuple[int, int, int] = (180, 40, 40)) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (120, 80), color=color).save(path, format="JPEG")
    return path


class _SequencedDetector:
    vehicle_model_loaded = True
    plate_model_loaded = True

    def __init__(self, results: list[DetectorResult]) -> None:
        self._results = list(results)
        self._idx = 0

    def detect(self, _image: object) -> DetectorResult:
        result = self._results[self._idx]
        self._idx += 1
        return result


class _FakeColorEstimator:
    def estimate(self, _vehicle_image: object) -> str | None:
        return "BLANC"


class _SequencedClassifier:
    is_loaded = True

    def __init__(self, results: list[MakeModelPrediction | None]) -> None:
        self._results = list(results)
        self._idx = 0

    def classify(self, _vehicle_image: object) -> MakeModelPrediction | None:
        result = self._results[self._idx]
        self._idx += 1
        return result


class _SequencedOcrEngine:
    def __init__(self, results: list[OcrPrediction]) -> None:
        self._results = list(results)
        self._idx = 0

    def read_plate(self, _plate_image: object) -> OcrPrediction:
        result = self._results[self._idx]
        self._idx += 1
        return result


class _SpyBackendClient:
    """Backend client stub that records calls to prove send_to_backend=False."""

    def __init__(self) -> None:
        self.calls: list[DetectionIngestionPayload] = []

    def send_detection(
        self,
        payload: DetectionIngestionPayload,
    ) -> DetectionIngestionResult:
        self.calls.append(payload)
        raise AssertionError("Backend client must never be called during offline evaluation.")


class TestOcrAndLevenshteinMetrics(unittest.TestCase):
    def test_levenshtein_distance(self) -> None:
        self.assertEqual(levenshtein_distance("48021|ب|6", "48021|ب|6"), 0)
        self.assertEqual(levenshtein_distance("", "abc"), 3)
        self.assertEqual(levenshtein_distance("abc", ""), 3)
        self.assertEqual(levenshtein_distance("kitten", "sitting"), 3)
        self.assertEqual(levenshtein_distance("48021|ب|6", "48029|ب|6"), 1)

    def test_compute_ocr_metrics_normalizes_arabic_plates_and_handles_none(self) -> None:
        # Exact match after normalize_plate ("48021 | ب | 6" == "٤٨٠٢١ ب ٦" -> "48021|ب|6")
        exact_report = compute_ocr_metrics(
            expected_plates=["48021 | ب | 6"],
            predicted_plates=["٤٨٠٢١ ب ٦"],
        )
        self.assertEqual(exact_report.total_samples, 1)
        self.assertEqual(exact_report.answered_samples, 1)
        self.assertEqual(exact_report.exact_matches, 1)
        self.assertEqual(exact_report.exact_match_rate, 1.0)
        self.assertEqual(exact_report.mean_edit_distance, 0.0)
        self.assertEqual(exact_report.mean_cer, 0.0)

        # Mix of exact match, 1-char error, and None prediction
        # "48021|ب|6" (len 9): exact -> dist 0, cer 0.0
        # "12345|أ|1" (len 9) vs "12346|أ|1": dist 1, cer 1/9
        # "99000|د|8" (len 9) vs None: dist 9, cer 1.0
        mixed = compute_ocr_metrics(
            expected_plates=["48021 | ب | 6", "12345|أ|1", "99000|د|8"],
            predicted_plates=["٤٨٠٢١ ب ٦", "12346|أ|1", None],
        )
        self.assertEqual(mixed.total_samples, 3)
        self.assertEqual(mixed.answered_samples, 2)
        self.assertEqual(mixed.exact_matches, 1)
        self.assertAlmostEqual(mixed.exact_match_rate, round(1 / 3, 4), places=4)
        self.assertAlmostEqual(mixed.mean_edit_distance, round((0 + 1 + 9) / 3, 4), places=4)
        self.assertAlmostEqual(mixed.mean_cer, round((0.0 + (1 / 9) + 1.0) / 3, 4), places=4)

        with self.assertRaises(ValueError):
            compute_ocr_metrics(["48021|ب|6"], ["48021|ب|6", None])


class TestDetectionClassificationAndLatencyMetrics(unittest.TestCase):
    def test_compute_ap50_and_detection_metrics_perfect_fn_fp_and_confidence_order(self) -> None:
        box_a = BoundingBox(x1=10, y1=10, x2=60, y2=60)
        box_far = BoundingBox(x1=200, y1=200, x2=250, y2=250)

        # Perfect match
        perfect_samples = [
            DetectionSample(predicted_bbox=box_a, ground_truth_bbox=box_a, confidence=0.95),
            DetectionSample(predicted_bbox=box_a, ground_truth_bbox=box_a, confidence=0.85),
        ]
        perfect_report = compute_detection_metrics(perfect_samples, iou_threshold=0.50)
        self.assertEqual(perfect_report.ap50, 1.0)
        self.assertEqual(perfect_report.precision, 1.0)
        self.assertEqual(perfect_report.recall, 1.0)
        self.assertEqual(perfect_report.f1_score, 1.0)
        self.assertEqual(perfect_report.mean_iou, 1.0)
        self.assertEqual(perfect_report.false_negatives, 0)
        self.assertEqual(perfect_report.false_positives, 0)

        # False negative (predicted_bbox=None) and false positive under IoU threshold
        mixed_samples = [
            DetectionSample(predicted_bbox=box_a, ground_truth_bbox=box_a, confidence=0.90),
            DetectionSample(predicted_bbox=None, ground_truth_bbox=box_a, confidence=0.0),
            DetectionSample(predicted_bbox=box_far, ground_truth_bbox=box_a, confidence=0.70),
        ]
        mixed_report = compute_detection_metrics(mixed_samples, iou_threshold=0.50)
        self.assertEqual(mixed_report.total_ground_truth, 3)
        self.assertEqual(mixed_report.total_predicted, 2)
        self.assertEqual(mixed_report.true_positives, 1)
        self.assertEqual(mixed_report.false_positives, 1)
        self.assertEqual(mixed_report.false_negatives, 2)
        self.assertEqual(mixed_report.precision, 0.5)
        self.assertAlmostEqual(mixed_report.recall, round(1 / 3, 4), places=4)

        # PR curve sorted by confidence: high-conf TP + low-conf FP > high-conf FP + low-conf TP
        tp_high_conf = [
            DetectionSample(predicted_bbox=box_a, ground_truth_bbox=box_a, confidence=0.95),
            DetectionSample(predicted_bbox=box_far, ground_truth_bbox=box_a, confidence=0.20),
        ]
        fp_high_conf = [
            DetectionSample(predicted_bbox=box_far, ground_truth_bbox=box_a, confidence=0.95),
            DetectionSample(predicted_bbox=box_a, ground_truth_bbox=box_a, confidence=0.20),
        ]
        ap_tp_first = compute_ap50(tp_high_conf, iou_threshold=0.50)
        ap_fp_first = compute_ap50(fp_high_conf, iou_threshold=0.50)
        self.assertEqual(ap_tp_first, 0.5)
        self.assertEqual(ap_fp_first, 0.25)
        self.assertGreater(ap_tp_first, ap_fp_first)

    def test_compute_classification_metrics_with_rejections(self) -> None:
        gts = ["Dacia|Sandero", "Dacia|Sandero", "Renault|Clio 5", "Renault|Clio 5"]
        preds: list[str | None] = ["Dacia|Sandero", None, "Renault|Clio 5", "Dacia|Sandero"]

        report = compute_classification_metrics(gts, preds)
        self.assertEqual(report.total_samples, 4)
        self.assertEqual(report.predicted_samples, 3)
        self.assertEqual(report.rejected_samples, 1)
        self.assertEqual(report.correct_predictions, 2)
        self.assertEqual(report.top1_accuracy, 0.5)
        self.assertAlmostEqual(report.answered_accuracy, round(2 / 3, 4), places=4)
        self.assertEqual(report.rejection_rate, 0.25)
        # Dacia: tp=1, fp=1, fn=1 -> F1=0.5; Renault: tp=1, fp=0, fn=1 -> F1=2/3; macro = (0.5 + 2/3)/2
        expected_macro_f1 = round((0.5 + (2.0 / 3.0)) / 2.0, 4)
        self.assertAlmostEqual(report.macro_f1, expected_macro_f1, places=4)

        empty = compute_classification_metrics([], [])
        self.assertEqual(empty.total_samples, 0)
        self.assertEqual(empty.macro_f1, 0.0)

        with self.assertRaises(ValueError):
            compute_classification_metrics(["A"], ["A", "B"])

    def test_compute_latency_stats_valid_empty_and_invalid(self) -> None:
        stats = compute_latency_stats([10.0, 20.0, 30.0, 40.0, 100.0])
        self.assertEqual(stats.sample_count, 5)
        self.assertEqual(stats.mean_ms, 40.0)
        self.assertEqual(stats.p50_ms, 30.0)
        self.assertEqual(stats.p95_ms, 88.0)
        self.assertEqual(stats.max_ms, 100.0)
        self.assertEqual(stats.fps, 25.0)

        empty = compute_latency_stats([])
        self.assertEqual(empty.sample_count, 0)
        self.assertEqual(empty.mean_ms, 0.0)
        self.assertEqual(empty.fps, 0.0)

        for bad_values in ([-1.0], [float("nan")], [float("inf")], [True]):
            with self.subTest(bad_values=bad_values):
                with self.assertRaises(ValueError):
                    compute_latency_stats(bad_values)


class TestManifestAndFullOfflineEvaluation(unittest.TestCase):
    def test_load_ground_truth_manifest_formats_and_security_rejections(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            img = _write_test_jpeg(root / "images" / "car1.jpg")

            # Format 1: JSON list
            list_manifest = root / "manifest_list.json"
            list_manifest.write_text(
                json.dumps(
                    [
                        {
                            "sample_id": "evt-001",
                            "image_path": "images/car1.jpg",
                            "camera_id": "maarif-cam-01",
                            "expected_plate": "48021|ب|6",
                            "expected_category": "VOITURE",
                            "expected_marque": "Dacia",
                            "expected_modele": "Sandero",
                            "expected_vehicle_bbox": [10, 10, 100, 70],
                            "expected_plate_bbox": [30, 45, 80, 60],
                        }
                    ]
                ),
                encoding="utf-8",
            )
            samples_list = load_ground_truth_manifest(list_manifest)
            self.assertEqual(len(samples_list), 1)
            self.assertEqual(samples_list[0].image_path, img.resolve())
            self.assertEqual(samples_list[0].camera_id, "maarif-cam-01")
            self.assertEqual(samples_list[0].expected_vehicle_bbox, BoundingBox(10, 10, 100, 70))

            # Format 2: {"samples": [...]}
            obj_manifest = root / "manifest_obj.json"
            obj_manifest.write_text(
                json.dumps({"samples": [{"image_path": "images/car1.jpg"}]}),
                encoding="utf-8",
            )
            samples_obj = load_ground_truth_manifest(obj_manifest)
            self.assertEqual(len(samples_obj), 1)
            self.assertEqual(samples_obj[0].sample_id, "sample-0000")

            # Path traversal rejection
            traversal_manifest = root / "traversal.json"
            traversal_manifest.write_text(
                json.dumps([{"image_path": "../secret.jpg"}]),
                encoding="utf-8",
            )
            with self.assertRaises(TrainingSecurityError):
                load_ground_truth_manifest(traversal_manifest)

            # Invalid camera_id rejection
            bad_cam_manifest = root / "bad_cam.json"
            bad_cam_manifest.write_text(
                json.dumps([{"image_path": "images/car1.jpg", "camera_id": "cam/../evil"}]),
                encoding="utf-8",
            )
            with self.assertRaises(ValueError):
                load_ground_truth_manifest(bad_cam_manifest)

            # Invalid bbox rejections (x2 <= x1, negative coord, wrong length)
            for idx, bad_bbox in enumerate(([50, 10, 40, 60], [-1, 0, 20, 20], [1, 2, 3])):
                with self.subTest(bad_bbox=bad_bbox):
                    bad_bbox_manifest = root / f"bad_bbox_{idx}.json"
                    bad_bbox_manifest.write_text(
                        json.dumps(
                            [
                                {
                                    "image_path": "images/car1.jpg",
                                    "expected_vehicle_bbox": bad_bbox,
                                }
                            ]
                        ),
                        encoding="utf-8",
                    )
                    with self.assertRaises(TrainingConfigError):
                        load_ground_truth_manifest(bad_bbox_manifest)

    def test_evaluate_ground_truth_manifest_markdown_and_export_reports(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            _write_test_jpeg(root / "images" / "s1.jpg", color=(200, 30, 30))
            _write_test_jpeg(root / "images" / "s2.jpg", color=(30, 30, 200))

            manifest_path = root / "eval_manifest.json"
            manifest_path.write_text(
                json.dumps(
                    {
                        "samples": [
                            {
                                "sample_id": "eval-001",
                                "image_path": "images/s1.jpg",
                                "camera_id": "maarif-cam-01",
                                "expected_plate": "48021 | ب | 6",
                                "expected_category": "VOITURE",
                                "expected_marque": "Dacia",
                                "expected_modele": "Sandero",
                                "expected_vehicle_bbox": [10, 10, 110, 70],
                                "expected_plate_bbox": [35, 45, 85, 62],
                            },
                            {
                                "sample_id": "eval-002",
                                "image_path": "images/s2.jpg",
                                "camera_id": "maarif-cam-02",
                                "expected_plate": "12345|أ|1",
                                "expected_category": "VOITURE",
                                "expected_marque": "Renault",
                                "expected_modele": "Clio 5",
                                "expected_vehicle_bbox": [10, 10, 110, 70],
                                "expected_plate_bbox": [35, 45, 85, 62],
                            },
                        ]
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )

            detector = _SequencedDetector(
                [
                    DetectorResult(
                        vehicle=VehicleDetection(
                            categorie_ia="VOITURE",
                            confidence=0.95,
                            bbox=BoundingBox(10, 10, 110, 70),
                        ),
                        plate=PlateDetection(
                            confidence=0.90,
                            bbox=BoundingBox(35, 45, 85, 62),
                        ),
                    ),
                    DetectorResult(
                        vehicle=VehicleDetection(
                            categorie_ia="VOITURE",
                            confidence=0.88,
                            bbox=BoundingBox(10, 10, 110, 70),
                        ),
                        plate=PlateDetection(
                            confidence=0.82,
                            bbox=BoundingBox(35, 45, 85, 62),
                        ),
                    ),
                ]
            )
            classifier = _SequencedClassifier(
                [
                    MakeModelPrediction(marque_ia="Dacia", modele_ia="Sandero", confidence=0.91),
                    None,  # Rejected under threshold
                ]
            )
            ocr_engine = _SequencedOcrEngine(
                [
                    OcrPrediction(matricule_lu="٤٨٠٢١ ب ٦", confidence=0.94),
                    OcrPrediction(matricule_lu="12346|أ|1", confidence=0.77),
                ]
            )
            spy_backend = _SpyBackendClient()

            pipeline = InferencePipeline(
                detector=detector,
                color_estimator=_FakeColorEstimator(),
                vehicle_classifier=classifier,
                ocr_engine=ocr_engine,
                backend_client=spy_backend,
            )

            # Deterministic clock: sample 1 -> 20 ms, sample 2 -> 40 ms
            ticks = iter([10.000, 10.020, 20.000, 20.040])
            report = evaluate_ground_truth_manifest(
                manifest_path=manifest_path,
                pipeline=pipeline,
                clock_fn=lambda: next(ticks),
            )

            # Offline evaluation must never contact backend (send_to_backend=False).
            self.assertEqual(spy_backend.calls, [])

            self.assertEqual(report.sample_count, 2)
            self.assertEqual(report.vehicle_detection.ap50, 1.0)
            self.assertEqual(report.plate_detection.ap50, 1.0)
            self.assertEqual(report.vehicle_category.top1_accuracy, 1.0)
            self.assertEqual(report.make_model.top1_accuracy, 0.5)
            self.assertEqual(report.make_model.answered_accuracy, 1.0)
            self.assertEqual(report.make_model.rejection_rate, 0.5)
            self.assertEqual(report.ocr.exact_matches, 1)
            self.assertEqual(report.ocr.exact_match_rate, 0.5)
            self.assertEqual(report.latency.mean_ms, 30.0)
            self.assertEqual(report.latency.p50_ms, 30.0)
            self.assertEqual(report.latency.max_ms, 40.0)
            self.assertAlmostEqual(report.latency.fps, round(1000.0 / 30.0, 4), places=4)

            markdown = render_markdown_report(report)
            self.assertIn("# Rapport d'évaluation du pipeline IA", markdown)
            self.assertIn("## 1. Détection d'objets", markdown)
            self.assertIn("## 2. Classification", markdown)
            self.assertIn("## 3. Reconnaissance optique des plaques (OCR)", markdown)
            self.assertIn("## 4. Latence et débit CPU", markdown)
            self.assertIn("100.00 %", markdown)

            out_json = root / "reports" / "eval.json"
            out_md = root / "reports" / "eval.md"
            written_json, written_md = export_evaluation_reports(
                report,
                output_json_path=out_json,
                output_markdown_path=out_md,
            )
            self.assertEqual(written_json, out_json.resolve())
            self.assertEqual(written_md, out_md.resolve())
            self.assertTrue(out_json.is_file())
            self.assertTrue(out_md.is_file())
            self.assertEqual(json.loads(out_json.read_text(encoding="utf-8")), report.to_dict())
            self.assertEqual(out_md.read_text(encoding="utf-8"), markdown)
            self.assertEqual(list((root / "reports").glob("*.tmp")), [])


if __name__ == "__main__":
    unittest.main()
