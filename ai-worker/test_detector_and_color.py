"""Unit tests for models, configuration, color estimation and YOLO ONNX decoding."""

from __future__ import annotations

import os
from pathlib import Path
import tempfile
import unittest
from unittest import mock

from PIL import Image

from app.color_estimator import (
    ColorEstimator,
    classify_hsv_pixel,
    estimate_dominant_color_from_hsv,
    estimate_dominant_color_from_rgb_matrix,
    rgb_to_opencv_hsv,
)
from app.config import Settings, load_settings
from app.detector import (
    COCO_VEHICLE_CLASSES,
    YoloOnnxDetector,
    apply_nms,
    compute_iou,
    compute_letterbox_params,
    decode_yolo_output,
    unscale_xywh_to_bbox,
)
from app.models import (
    VEHICLE_COLORS,
    AnalysisResult,
    BoundingBox,
    DetectorResult,
    MakeModelPrediction,
    OcrPrediction,
    PlateDetection,
    VehicleDetection,
)


class BoundingBoxAndAnalysisResultTests(unittest.TestCase):
    def test_bounding_box_geometry_and_serialization(self) -> None:
        box = BoundingBox(x1=10, y1=20, x2=110, y2=70)
        self.assertEqual(box.width, 100)
        self.assertEqual(box.height, 50)
        self.assertEqual(box.area, 5000)
        self.assertEqual(box.to_list(), [10, 20, 110, 70])

    def test_bounding_box_inverted_dimensions_and_clamp(self) -> None:
        inverted = BoundingBox(x1=50, y1=40, x2=10, y2=5)
        self.assertEqual(inverted.width, 0)
        self.assertEqual(inverted.height, 0)
        self.assertEqual(inverted.area, 0)

        overflow = BoundingBox(x1=-25, y1=-10, x2=500, y2=300)
        clamped = overflow.clamp(max_width=200, max_height=150)
        self.assertEqual(clamped, BoundingBox(x1=0, y1=0, x2=200, y2=150))

    def test_analysis_result_delegated_properties_and_to_dict(self) -> None:
        vehicle = VehicleDetection(
            categorie_ia="VOITURE",
            confidence=0.91,
            bbox=BoundingBox(x1=10, y1=20, x2=210, y2=180),
        )
        plate = PlateDetection(
            confidence=0.84,
            bbox=BoundingBox(x1=60, y1=130, x2=140, y2=155),
        )
        make_model = MakeModelPrediction(
            marque_ia="Dacia",
            modele_ia="Sandero",
            confidence=0.88,
        )
        ocr = OcrPrediction(matricule_lu="48021|ب|6", confidence=0.93)
        result = AnalysisResult(
            vehicle=vehicle,
            plate=plate,
            couleur_ia="ROUGE",
            make_model=make_model,
            ocr=ocr,
        )

        self.assertEqual(result.categorie_ia, "VOITURE")
        self.assertAlmostEqual(result.confiance_yolo or 0.0, 0.91)
        self.assertEqual(result.matricule_lu, "48021|ب|6")
        self.assertAlmostEqual(result.confiance_ocr or 0.0, 0.93)
        self.assertEqual(result.marque_ia, "Dacia")
        self.assertEqual(result.modele_ia, "Sandero")
        self.assertAlmostEqual(result.confiance_marque or 0.0, 0.88)
        self.assertEqual(
            result.to_dict(),
            {
                "categorie_ia": "VOITURE",
                "couleur_ia": "ROUGE",
                "confiance_yolo": 0.91,
                "matricule_lu": "48021|ب|6",
                "confiance_ocr": 0.93,
                "marque_ia": "Dacia",
                "modele_ia": "Sandero",
                "confiance_marque": 0.88,
                "vehicle_bbox": [10, 20, 210, 180],
                "plate_bbox": [60, 130, 140, 155],
            },
        )

    def test_analysis_result_handles_none_subobjects(self) -> None:
        result = AnalysisResult(
            vehicle=None,
            plate=None,
            couleur_ia=None,
            make_model=None,
            ocr=OcrPrediction(),
        )
        self.assertIsNone(result.categorie_ia)
        self.assertIsNone(result.confiance_yolo)
        self.assertIsNone(result.matricule_lu)
        self.assertIsNone(result.confiance_ocr)
        self.assertIsNone(result.marque_ia)
        self.assertIsNone(result.modele_ia)
        self.assertIsNone(result.confiance_marque)
        self.assertEqual(
            result.to_dict(),
            {
                "categorie_ia": None,
                "couleur_ia": None,
                "confiance_yolo": None,
                "matricule_lu": None,
                "confiance_ocr": None,
                "marque_ia": None,
                "modele_ia": None,
                "confiance_marque": None,
                "vehicle_bbox": None,
                "plate_bbox": None,
            },
        )


class SettingsConfigTests(unittest.TestCase):
    def test_settings_reads_environment_and_models_path(self) -> None:
        env = {
            "MINIO_ENDPOINT": "minio.local:9000",
            "MINIO_SECURE": "true",
            "MODELS_DIR": "/tmp/custom-models",
            "VEHICLE_CONFIDENCE_THRESHOLD": "0.42",
            "MAX_UPLOAD_BYTES": "2048000",
            "FRONTEND_ORIGINS": "http://localhost:5173, *, , https://supervision.local ",
        }
        with mock.patch.dict(os.environ, env, clear=True):
            cfg = load_settings()

        self.assertEqual(cfg.minio_endpoint, "minio.local:9000")
        self.assertTrue(cfg.minio_secure)
        self.assertEqual(cfg.models_path, Path("/tmp/custom-models"))
        self.assertAlmostEqual(cfg.vehicle_confidence_threshold, 0.42)
        self.assertEqual(cfg.max_upload_bytes, 2048000)
        self.assertEqual(
            cfg.cors_origins,
            ["http://localhost:5173", "https://supervision.local"],
        )

    def test_cors_origins_rejects_wildcard_and_empty_entries(self) -> None:
        cfg = Settings(frontend_origins=" * , , http://127.0.0.1:5173 , * ")
        self.assertEqual(cfg.cors_origins, ["http://127.0.0.1:5173"])

    def test_settings_repr_never_leaks_secrets(self) -> None:
        cfg = Settings(
            minio_secret_key="TOPSECRET1",
            keycloak_ai_worker_client_secret="TOPSECRET2",
        )
        rendered = repr(cfg)
        self.assertNotIn("TOPSECRET1", rendered)
        self.assertNotIn("TOPSECRET2", rendered)


class ColorEstimatorTests(unittest.TestCase):
    def test_rgb_to_opencv_hsv_primary_and_achromatic_colors(self) -> None:
        self.assertEqual(rgb_to_opencv_hsv(255, 0, 0), (0, 255, 255))
        self.assertEqual(rgb_to_opencv_hsv(0, 255, 0), (60, 255, 255))
        self.assertEqual(rgb_to_opencv_hsv(0, 0, 255), (120, 255, 255))
        self.assertEqual(rgb_to_opencv_hsv(255, 255, 255), (0, 0, 255))
        self.assertEqual(rgb_to_opencv_hsv(0, 0, 0), (0, 0, 0))

    def test_classify_hsv_pixel_covers_all_eight_vehicle_colors(self) -> None:
        samples = [
            ((0, 0, 20), "NOIR"),
            ((0, 10, 240), "BLANC"),
            ((0, 15, 120), "GRIS"),
            ((5, 220, 200), "ROUGE"),
            ((175, 220, 200), "ROUGE"),
            ((15, 220, 220), "ORANGE"),
            ((30, 220, 220), "JAUNE"),
            ((60, 220, 200), "VERT"),
            ((115, 220, 200), "BLEU"),
        ]
        seen: set[str] = set()
        for hsv, expected in samples:
            actual = classify_hsv_pixel(*hsv)
            self.assertEqual(actual, expected)
            seen.add(actual)
        self.assertEqual(seen, set(VEHICLE_COLORS))

    def test_estimate_dominant_color_from_hsv(self) -> None:
        self.assertIsNone(estimate_dominant_color_from_hsv([]))
        pixels = [
            (115, 220, 200),
            (120, 210, 210),
            (5, 230, 220),
        ]
        self.assertEqual(estimate_dominant_color_from_hsv(pixels), "BLEU")

    def test_estimate_dominant_color_from_rgb_matrix_uses_central_roi(self) -> None:
        self.assertIsNone(estimate_dominant_color_from_rgb_matrix([]))
        # 10x10 matrix: blue border (rows/cols 0..1 and 8..9), red central ROI (2..7).
        matrix: list[list[tuple[int, int, int]]] = []
        for row in range(10):
            line: list[tuple[int, int, int]] = []
            for col in range(10):
                if 2 <= row <= 7 and 2 <= col <= 7:
                    line.append((230, 20, 20))
                else:
                    line.append((20, 40, 230))
            matrix.append(line)
        self.assertEqual(estimate_dominant_color_from_rgb_matrix(matrix), "ROUGE")

    def test_color_estimator_pil_images_and_none(self) -> None:
        estimator = ColorEstimator()
        self.assertIsNone(estimator.estimate(None))

        cases = [
            ((220, 20, 20), "ROUGE"),
            ((20, 40, 220), "BLEU"),
            ((245, 245, 245), "BLANC"),
            ((10, 10, 10), "NOIR"),
        ]
        for rgb, expected in cases:
            with self.subTest(expected=expected):
                img = Image.new("RGB", (40, 40), color=rgb)
                self.assertEqual(estimator.estimate(img), expected)

    def test_classify_hsv_pixel_calibrated_thresholds_and_bounded_blue(self) -> None:
        # BLACK_VALUE_MAX = 45
        self.assertEqual(classify_hsv_pixel(115, 220, 45), "NOIR")
        self.assertEqual(classify_hsv_pixel(0, 20, 46), "GRIS")

        # LOW_SATURATION_MAX = 55 filters weakly saturated sky reflections on gray/white cars
        self.assertEqual(classify_hsv_pixel(115, 55, 140), "GRIS")
        self.assertEqual(classify_hsv_pixel(115, 55, 210), "BLANC")
        self.assertEqual(classify_hsv_pixel(115, 56, 140), "BLEU")

        # BLUE strictly bounded to H in [90, 135]; other hues reclassified cleanly
        self.assertEqual(classify_hsv_pixel(89, 200, 180), "VERT")
        self.assertEqual(classify_hsv_pixel(90, 200, 180), "BLEU")
        self.assertEqual(classify_hsv_pixel(135, 200, 180), "BLEU")
        self.assertEqual(classify_hsv_pixel(136, 200, 180), "GRIS")
        self.assertEqual(classify_hsv_pixel(145, 200, 210), "BLANC")
        self.assertEqual(classify_hsv_pixel(155, 200, 180), "ROUGE")

    def test_estimate_dominant_color_prioritizes_chromatic_at_25_percent(self) -> None:
        # 70% dark/gray + 30% red -> chromatic >= 25% wins over achromatic majority
        mostly_dark_with_red = [(0, 0, 20)] * 7 + [(5, 220, 200)] * 3
        self.assertEqual(estimate_dominant_color_from_hsv(mostly_dark_with_red), "ROUGE")

        # Boundary: exactly 25% chromatic -> chromatic wins
        exact_threshold = [(0, 10, 120)] * 3 + [(60, 220, 200)] * 1
        self.assertEqual(estimate_dominant_color_from_hsv(exact_threshold), "VERT")

        # 80% white + 20% blue -> chromatic < 25% falls back to achromatic majority
        mostly_white_with_blue = [(0, 10, 240)] * 4 + [(115, 220, 200)] * 1
        self.assertEqual(estimate_dominant_color_from_hsv(mostly_white_with_blue), "BLANC")

    def test_estimate_dominant_color_uses_hood_body_roi(self) -> None:
        # 100x100 car crop: dark windshield (Y < 42), black grille (Y >= 72),
        # blue side margins (X < 20 or X >= 80), red hood/body in Y in [42, 71], X in [20, 79].
        img = Image.new("RGB", (100, 100), color=(15, 15, 15))
        for y in range(100):
            for x in range(100):
                if 42 <= y < 72 and 20 <= x < 80:
                    img.putpixel((x, y), (225, 25, 25))
                elif 42 <= y < 72:
                    img.putpixel((x, y), (20, 40, 225))
        self.assertEqual(ColorEstimator().estimate(img), "ROUGE")


class DetectorTests(unittest.TestCase):
    def test_compute_letterbox_params_landscape_and_validation(self) -> None:
        scale, new_w, new_h, pad_x, pad_y = compute_letterbox_params(1280, 640, 640)
        self.assertAlmostEqual(scale, 0.5)
        self.assertEqual((new_w, new_h), (640, 320))
        self.assertEqual((pad_x, pad_y), (0, 160))

        with self.assertRaises(ValueError):
            compute_letterbox_params(0, 640, 640)

    def test_unscale_xywh_to_bbox_and_clamping(self) -> None:
        bbox = unscale_xywh_to_bbox(
            cx=320.0,
            cy=320.0,
            w=200.0,
            h=100.0,
            scale=0.5,
            pad_x=0,
            pad_y=160,
            orig_width=1280,
            orig_height=640,
        )
        self.assertEqual(bbox, BoundingBox(x1=440, y1=220, x2=840, y2=420))

        clamped = unscale_xywh_to_bbox(
            cx=10.0,
            cy=10.0,
            w=500.0,
            h=500.0,
            scale=1.0,
            pad_x=0,
            pad_y=0,
            orig_width=100,
            orig_height=80,
        )
        self.assertEqual(clamped, BoundingBox(x1=0, y1=0, x2=100, y2=80))

        with self.assertRaises(ValueError):
            unscale_xywh_to_bbox(10, 10, 10, 10, 0.0, 0, 0, 100, 100)

    def test_compute_iou_and_apply_nms(self) -> None:
        box_a = BoundingBox(0, 0, 100, 100)
        box_b = BoundingBox(0, 0, 100, 100)
        box_c = BoundingBox(200, 200, 300, 300)
        box_overlap = BoundingBox(10, 10, 105, 105)

        self.assertAlmostEqual(compute_iou(box_a, box_b), 1.0)
        self.assertAlmostEqual(compute_iou(box_a, box_c), 0.0)
        self.assertGreater(compute_iou(box_a, box_overlap), 0.5)

        self.assertEqual(apply_nms([]), [])
        kept = apply_nms(
            [
                (2, 0.75, box_overlap),
                (2, 0.92, box_a),
                (5, 0.80, box_c),
            ],
            iou_threshold=0.45,
        )
        self.assertEqual(kept, [(2, 0.92, box_a), (5, 0.80, box_c)])

    def test_decode_yolo_output_both_orientations_and_filtering(self) -> None:
        # 8 classes -> 4 + 8 = 12 features per anchor.
        # Anchor 0: class 2 (VOITURE) score 0.90 -> kept
        # Anchor 1: class 2 duplicate overlapping box score 0.70 -> suppressed by NMS
        # Anchor 2: class 0 (person, disallowed) score 0.95 -> filtered out
        # Anchor 3: class 5 (BUS) score 0.20 (< threshold 0.35) -> filtered out
        # Anchor 4: class 7 (CAMION) score 0.80 distinct box -> kept
        anchor_0 = [160.0, 160.0, 100.0, 80.0, 0.01, 0.01, 0.90, 0.01, 0.01, 0.01, 0.01, 0.01]
        anchor_1 = [162.0, 162.0, 100.0, 80.0, 0.01, 0.01, 0.70, 0.01, 0.01, 0.01, 0.01, 0.01]
        anchor_2 = [400.0, 400.0, 80.0, 80.0, 0.95, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01]
        anchor_3 = [450.0, 150.0, 90.0, 60.0, 0.01, 0.01, 0.01, 0.01, 0.01, 0.20, 0.01, 0.01]
        anchor_4 = [500.0, 500.0, 120.0, 100.0, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.80]

        anchors_n_by_f = [anchor_0, anchor_1, anchor_2, anchor_3, anchor_4]
        anchors_f_by_n = [
            [anchors_n_by_f[n][f] for n in range(len(anchors_n_by_f))]
            for f in range(len(anchor_0))
        ]

        allowed = set(COCO_VEHICLE_CLASSES.keys())
        hits_f_by_n = decode_yolo_output(
            raw_output=anchors_f_by_n,
            orig_width=640,
            orig_height=640,
            allowed_classes=allowed,
            conf_threshold=0.35,
            target_size=640,
        )
        hits_n_by_f = decode_yolo_output(
            raw_output=anchors_n_by_f,
            orig_width=640,
            orig_height=640,
            allowed_classes=allowed,
            conf_threshold=0.35,
            target_size=640,
        )

        self.assertEqual(hits_f_by_n, hits_n_by_f)
        self.assertEqual(len(hits_f_by_n), 2)
        self.assertEqual(hits_f_by_n[0][0], 2)
        self.assertAlmostEqual(hits_f_by_n[0][1], 0.90)
        self.assertEqual(hits_f_by_n[1][0], 7)
        self.assertAlmostEqual(hits_f_by_n[1][1], 0.80)

    def test_yolo_detector_without_onnx_files_never_crashes(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            detector = YoloOnnxDetector(models_dir=Path(tmpdir))
            self.assertFalse(detector.vehicle_model_loaded)
            self.assertFalse(detector.plate_model_loaded)

            image = Image.new("RGB", (320, 240), color=(120, 120, 120))
            result = detector.detect(image)
            self.assertEqual(result, DetectorResult(vehicle=None, plate=None))

    def test_yolo_detector_rejects_model_path_traversal(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            base = Path(tmpdir)
            for bad_name in ("../escape.onnx", "../../etc/passwd", "/etc/passwd", ""):
                with self.subTest(vehicle_model_filename=bad_name):
                    with self.assertRaises(ValueError):
                        YoloOnnxDetector(models_dir=base, vehicle_model_filename=bad_name)
                with self.subTest(plate_model_filename=bad_name):
                    with self.assertRaises(ValueError):
                        YoloOnnxDetector(models_dir=base, plate_model_filename=bad_name)

    def test_detect_vehicle_falls_back_to_zoomed_roi_and_translates_bbox(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            detector = YoloOnnxDetector(models_dir=Path(tmpdir))
            detector._vehicle_load_attempted = True
            detector._vehicle_session = object()
            image = Image.new("RGB", (1000, 500), color=(80, 80, 80))

            calls: list[tuple[tuple[int, int], float]] = []

            def fake_run(
                *,
                session: object,
                image: object,
                allowed_classes: set[int],
                conf_threshold: float,
            ) -> list[tuple[int, float, BoundingBox]]:
                assert isinstance(image, Image.Image)
                calls.append((image.size, conf_threshold))
                if len(calls) == 1:
                    return []
                return [(2, 0.25, BoundingBox(10, 20, 110, 120))]

            with mock.patch.object(detector, "_run_yolo_session", side_effect=fake_run):
                vehicle = detector.detect_vehicle(image)

        self.assertIsNotNone(vehicle)
        assert vehicle is not None
        self.assertEqual(vehicle.categorie_ia, "VOITURE")
        self.assertAlmostEqual(vehicle.confidence, 0.25)
        # ROI starts at x=150 (0.15*1000), y=100 (0.20*500)
        self.assertEqual(vehicle.bbox, BoundingBox(160, 120, 260, 220))
        self.assertEqual(calls[0], ((1000, 500), 0.35))
        self.assertEqual(calls[1], ((700, 400), 0.22))

    def test_propose_plate_tries_zoomed_roi_before_full_image_when_vehicle_missing(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            detector = YoloOnnxDetector(models_dir=Path(tmpdir))
            detector._plate_load_attempted = True
            detector._plate_session = object()
            image = Image.new("RGB", (1000, 500), color=(80, 80, 80))

            seen_sizes: list[tuple[int, int]] = []

            def fake_run(
                *,
                session: object,
                image: object,
                allowed_classes: set[int],
                conf_threshold: float,
            ) -> list[tuple[int, float, BoundingBox]]:
                assert isinstance(image, Image.Image)
                seen_sizes.append(image.size)
                return [(0, 0.823, BoundingBox(50, 60, 150, 90))]

            with mock.patch.object(detector, "_run_yolo_session", side_effect=fake_run):
                plate = detector._propose_plate(image, vehicle_bbox=None)

        self.assertIsNotNone(plate)
        assert plate is not None
        self.assertEqual(seen_sizes, [(700, 400)])
        self.assertAlmostEqual(plate.confidence, 0.823)
        self.assertEqual(plate.bbox, BoundingBox(200, 160, 300, 190))

    def test_detect_plate_upscales_3x_before_rectification_when_proposal_is_small(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            detector = YoloOnnxDetector(models_dir=Path(tmpdir))
            image = Image.new("RGB", (640, 480), color=(100, 100, 100))
            small_proposal = PlateDetection(confidence=0.80, bbox=BoundingBox(200, 200, 267, 229))
            rectified_face = Image.new("RGB", (224, 60), color=(240, 240, 240))
            captured_sizes: list[tuple[int, int]] = []

            def fake_locate(img: Image.Image, box: BoundingBox) -> tuple[BoundingBox, Image.Image]:
                captured_sizes.append(img.size)
                return (BoundingBox(39, 42, 240, 129), rectified_face)

            with (
                mock.patch.object(detector, "_propose_plate", return_value=small_proposal),
                mock.patch("app.plate_geometry.locate_segmented_plate", side_effect=fake_locate),
            ):
                result = detector.detect_plate(image, vehicle_bbox=None)

        self.assertIsNotNone(result)
        assert result is not None
        self.assertIs(result.rectified, rectified_face)
        self.assertAlmostEqual(result.confidence, 0.80)
        # Expanded box: dx=67//5=13, dy=29//2=14 -> [187, 186, 280, 243] => 93x57 -> 3x => 279x171
        self.assertEqual(captured_sizes, [(279, 171)])
        self.assertEqual(result.bbox, BoundingBox(200, 200, 267, 229))


if __name__ == "__main__":
    unittest.main()
