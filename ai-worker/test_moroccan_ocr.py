"""Regression coverage for the structured Moroccan plate reader and Arabic letter classifier."""

from __future__ import annotations

import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

from PIL import Image, ImageDraw

from app.arabic_letter_classifier import (
    CIVIL_MOROCCAN_PLATE_LETTERS,
    ArabicLetterClassifier,
    load_letter_labels,
    select_arabic_letter,
)
from app.models import BoundingBox, DetectorResult, OcrPrediction, PlateDetection
from app.moroccan_ocr import (
    MoroccanPlateOcr,
    _trim_frame_border_rows,
    find_separator_columns,
    segment_moroccan_plate,
)
from app.pipeline import InferencePipeline


def _make_plate_with_bars(width: int = 80, height: int = 24, left_x: int = 44, right_x: int = 62) -> Image.Image:
    plate = Image.new("RGB", (width, height), (245, 245, 245))
    draw = ImageDraw.Draw(plate)
    draw.line([(left_x, 2), (left_x, height - 3)], fill=(15, 15, 15), width=2)
    draw.line([(right_x, 2), (right_x, height - 3)], fill=(15, 15, 15), width=2)
    return plate


class ArabicLetterClassifierTests(unittest.TestCase):
    def test_loads_valid_arabic_labels_and_ignores_invalid_entries(self) -> None:
        with TemporaryDirectory() as tmp_dir:
            labels_path = Path(tmp_dir) / "labels.json"
            labels_path.write_text(
                json.dumps({"0": "أ", "1": "ب", "2": "X", "bad": "د", "-1": "ه"}),
                encoding="utf-8",
            )
            loaded = load_letter_labels(labels_path)

        self.assertEqual(loaded, {0: "أ", 1: "ب"})

    def test_select_arabic_letter_applies_softmax_and_threshold(self) -> None:
        labels = {0: "أ", 1: "ب", 2: "ه"}
        result = select_arabic_letter([4.0, 0.2, 0.1], labels, conf_threshold=0.60)
        self.assertIsNotNone(result)
        assert result is not None
        self.assertEqual(result[0], "أ")
        self.assertGreater(result[1], 0.90)

        low = select_arabic_letter([0.4, 0.3, 0.3], labels, conf_threshold=0.60)
        self.assertIsNone(low)

    def test_classifier_uses_runner_and_rejects_path_traversal_and_nul(self) -> None:
        with TemporaryDirectory() as tmp_dir:
            classifier = ArabicLetterClassifier(
                models_dir=tmp_dir,
                session_runner=lambda _img: [0.05, 0.90, 0.05],
                labels={0: "أ", 1: "ه", 2: "د"},
                conf_threshold=0.60,
            )
            self.assertTrue(classifier.is_loaded)
            self.assertEqual(classifier.classify(Image.new("RGB", (16, 20), "white")), ("ه", 0.9))

            for bad_name in ("../outside.onnx", "model\x00.onnx", "sub/model.onnx"):
                with self.subTest(bad_name=bad_name):
                    unsafe = ArabicLetterClassifier(
                        models_dir=tmp_dir,
                        model_filename=bad_name,
                        labels_filename="labels.json",
                    )
                    self.assertFalse(unsafe.is_loaded)

    def test_load_artifacts_calls_create_onnx_session_with_model_path(self) -> None:
        with TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            model_file = root / "arabic_letter_classifier.onnx"
            labels_file = root / "arabic_letter_classifier_labels.json"
            model_file.write_bytes(b"fake-onnx")
            labels_file.write_text(json.dumps({"0": "أ", "1": "ب"}), encoding="utf-8")

            fake_input = Mock()
            fake_input.shape = [1, 3, 64, 64]
            fake_session = Mock()
            fake_session.get_inputs.return_value = [fake_input]

            with patch(
                "app.arabic_letter_classifier.create_onnx_session",
                return_value=fake_session,
            ) as create_mock:
                classifier = ArabicLetterClassifier(models_dir=root)

            self.assertTrue(classifier.is_loaded)
            create_mock.assert_called_once_with(model_file.resolve())

    def test_select_arabic_letter_masks_non_civil_moroccan_letters(self) -> None:
        for excluded in ("ذ", "ظ", "ض", "ث", "خ", "غ", "ش", "ز"):
            self.assertNotIn(excluded, CIVIL_MOROCCAN_PLATE_LETTERS)
        for included in ("أ", "ب", "د", "ه", "و", "ي"):
            self.assertIn(included, CIVIL_MOROCCAN_PLATE_LETTERS)

        labels = {0: "د", 1: "ذ", 2: "ظ", 3: "أ"}
        from_logits = select_arabic_letter([3.5, 5.0, 4.2, 0.1], labels, conf_threshold=0.60)
        self.assertIsNotNone(from_logits)
        assert from_logits is not None
        self.assertEqual(from_logits[0], "د")
        self.assertGreater(from_logits[1], 0.90)

        from_probs = select_arabic_letter([0.35, 0.55, 0.05, 0.05], labels, conf_threshold=0.60)
        self.assertEqual(from_probs, ("د", 0.875))

        only_non_civil = select_arabic_letter([0.7, 0.3], {0: "ذ", 1: "ظ"}, conf_threshold=0.60)
        self.assertIsNone(only_non_civil)


class MoroccanSegmentationTests(unittest.TestCase):
    def test_detects_vertical_separator_bars_and_splits_three_compartments(self) -> None:
        plate = _make_plate_with_bars(width=80, height=24, left_x=44, right_x=62)
        left_bar, right_bar = find_separator_columns(plate)

        self.assertIn(left_bar, (43, 44, 45))
        self.assertIn(right_bar, (61, 62, 63))

        serial, letter, region = segment_moroccan_plate(plate)
        self.assertEqual(serial.height, 24)
        self.assertEqual(letter.height, 24)
        self.assertEqual(region.height, 24)
        self.assertGreater(letter.width, 10)

    def test_falls_back_cleanly_when_bars_are_missing_or_image_tiny(self) -> None:
        blank_plate = Image.new("RGB", (80, 24), "white")
        serial, letter, region = segment_moroccan_plate(blank_plate)
        self.assertGreater(serial.width, 20)
        self.assertGreater(letter.width, 10)
        self.assertGreater(region.width, 10)

        tiny = Image.new("RGB", (1, 1), (200, 200, 200))
        s_tiny, l_tiny, r_tiny = segment_moroccan_plate(tiny)
        self.assertEqual(s_tiny.size, (1, 1))
        self.assertEqual(l_tiny.size, (1, 1))
        self.assertEqual(r_tiny.size, (1, 1))

    def test_trims_top_and_bottom_frame_border_rows_without_clipping_diacritics(self) -> None:
        plate = _make_plate_with_bars(width=80, height=24, left_x=44, right_x=62)
        draw = ImageDraw.Draw(plate)
        draw.rectangle([(0, 0), (79, 1)], fill=(10, 10, 10))
        draw.rectangle([(0, 22), (79, 23)], fill=(10, 10, 10))
        draw.rectangle([(50, 9), (56, 15)], fill=(15, 15, 15))

        serial, letter, region = segment_moroccan_plate(plate)
        self.assertEqual(serial.height, 24)
        self.assertEqual(region.height, 24)
        self.assertEqual(letter.height, 20)

        heavy_border = Image.new("RGB", (20, 24), (245, 245, 245))
        heavy_draw = ImageDraw.Draw(heavy_border)
        heavy_draw.rectangle([(0, 0), (19, 4)], fill=(10, 10, 10))
        heavy_draw.rectangle([(0, 20), (19, 23)], fill=(10, 10, 10))
        self.assertEqual(_trim_frame_border_rows(heavy_border).height, 19)

        diacritic_crop = Image.new("RGB", (20, 24), (245, 245, 245))
        diacritic_draw = ImageDraw.Draw(diacritic_crop)
        diacritic_draw.rectangle([(9, 1), (11, 3)], fill=(15, 15, 15))
        diacritic_draw.rectangle([(7, 8), (13, 18)], fill=(15, 15, 15))
        diacritic_draw.rectangle([(9, 21), (11, 22)], fill=(15, 15, 15))
        self.assertEqual(_trim_frame_border_rows(diacritic_crop).height, 24)


class MoroccanPlateOcrTests(unittest.TestCase):
    def setUp(self) -> None:
        self.plate = _make_plate_with_bars(width=80, height=24, left_x=44, right_x=62)
        model_dir = self.enterContext(TemporaryDirectory())
        self.model_path = Path(model_dir) / "arabic-model.onnx"
        self.model_path.touch()
        self.digits = Mock(return_value=([("48021", 0.96), ("6", 0.92)], 0.01))
        self.letters = Mock(return_value=([("ب", 0.90), ("ب", 0.94), ("", 0.0)], 0.01))
        build_patch = patch("app.moroccan_ocr._build_arabic_recognizer", return_value=self.letters)
        self.build_arabic = build_patch.start()
        self.addCleanup(build_patch.stop)
        self.engine = MoroccanPlateOcr(self.model_path, self.digits)

    def test_prefers_dedicated_arabic_letter_classifier_when_loaded(self) -> None:
        letter_classifier = Mock()
        letter_classifier.is_loaded = True
        letter_classifier.classify.return_value = ("أ", 0.97)
        self.digits.return_value = ([("53142", 0.99), ("6", 0.98)], 0.01)

        engine = MoroccanPlateOcr(
            arabic_model_path=self.model_path,
            recognize_digits=self.digits,
            letter_classifier=letter_classifier,
        )
        result = engine.read_plate(self.plate)

        self.assertEqual(result, OcrPrediction("53142|أ|6", 0.97))
        letter_classifier.classify.assert_called_once()
        self.build_arabic.assert_not_called()

    def test_combines_two_numeric_fields_and_consistent_arabic_letter_fallback(self) -> None:
        result = self.engine.read_plate(self.plate)

        self.assertEqual(result, OcrPrediction("48021|ب|6", 0.92))
        self.build_arabic.assert_called_once_with(self.model_path)
        self.assertEqual(len(self.digits.call_args.args[0]), 2)
        self.assertEqual(len(self.letters.call_args.args[0]), 3)

    def test_rejects_incorrect_digit_counts_and_non_numeric_fields(self) -> None:
        for serial, district in (("480210", "6"), ("48021", "601"), ("48I21", "6"), ("48021", "")):
            with self.subTest(serial=serial, district=district):
                self.digits.return_value = ([(serial, 0.99), (district, 0.99)], 0.01)
                self.assertEqual(self.engine.read_plate(self.plate), OcrPrediction(None, None))

        self.build_arabic.assert_not_called()

    def test_rejects_non_finite_or_low_numeric_confidence(self) -> None:
        for confidence in (float("nan"), float("inf"), 0.50):
            with self.subTest(confidence=confidence):
                self.digits.return_value = ([("48021", confidence), ("6", 0.98)], 0.01)
                self.assertEqual(self.engine.read_plate(self.plate), OcrPrediction(None, None))

        self.build_arabic.assert_not_called()

    def test_rejects_when_only_one_window_recognizes_an_arabic_letter(self) -> None:
        self.letters.return_value = ([("ب", 0.99), ("L", 0.99), ("", 0.0)], 0.01)
        self.assertEqual(self.engine.read_plate(self.plate), OcrPrediction(None, None))

    def test_rejects_a_confident_dissenting_letter_even_with_two_votes(self) -> None:
        self.letters.return_value = ([("ب", 0.99), ("ب", 0.98), ("د", 0.97)], 0.01)
        self.assertEqual(self.engine.read_plate(self.plate), OcrPrediction(None, None))

    def test_allows_low_confidence_window_to_abstain(self) -> None:
        self.letters.return_value = ([("ب", 0.90), ("ب", 0.94), ("د", 0.45)], 0.01)
        self.assertEqual(self.engine.read_plate(self.plate), OcrPrediction("48021|ب|6", 0.92))

    def test_unavailable_arabic_model_keeps_the_plate_uncertain(self) -> None:
        self.build_arabic.side_effect = RuntimeError("unavailable")
        self.assertEqual(self.engine.read_plate(self.plate), OcrPrediction(None, None))

    def test_missing_capture_does_not_initialize_the_ocr(self) -> None:
        self.assertEqual(self.engine.read_plate(None), OcrPrediction(None, None))
        self.digits.assert_not_called()
        self.build_arabic.assert_not_called()

    def test_upscales_small_plate_before_letter_classification(self) -> None:
        seen_letter_sizes: list[tuple[int, int]] = []
        letter_classifier = Mock()
        letter_classifier.is_loaded = True

        def fake_classify(crop: Image.Image) -> tuple[str, float]:
            seen_letter_sizes.append(crop.size)
            return ("ه", 0.96)

        letter_classifier.classify.side_effect = fake_classify
        self.digits.return_value = ([("86325", 0.98), ("6", 0.97)], 0.01)
        engine = MoroccanPlateOcr(
            arabic_model_path=self.model_path,
            recognize_digits=self.digits,
            letter_classifier=letter_classifier,
        )

        small_plate = _make_plate_with_bars(width=80, height=24, left_x=44, right_x=62)
        result = engine.read_plate(small_plate)
        self.assertEqual(result, OcrPrediction("86325|ه|6", 0.96))
        self.assertGreaterEqual(seen_letter_sizes[0][0], 30)
        self.assertGreaterEqual(seen_letter_sizes[0][1], 40)

        rectified_plate = _make_plate_with_bars(width=224, height=60, left_x=125, right_x=175)
        engine.read_plate(rectified_plate)
        # 224x60 >= (200, 55), so it is NOT upscaled upstream
        self.assertLess(seen_letter_sizes[1][1], 60)


class MoroccanOcrRoutingTests(unittest.TestCase):
    def setUp(self) -> None:
        jpeg_buffer = io.BytesIO()
        Image.new("RGB", (80, 60), "white").save(jpeg_buffer, format="JPEG")
        self.jpeg = jpeg_buffer.getvalue()
        self.detector = Mock(
            **{"detect.return_value": DetectorResult(plate=PlateDetection(0.91, BoundingBox(8, 12, 64, 29)))}
        )
        self.color_estimator = Mock(**{"estimate.return_value": "BLEU"})
        self.vehicle_classifier = Mock(**{"classify.return_value": None})
        self.default_ocr = Mock(**{"read_plate.return_value": OcrPrediction("PFA-001", 0.9)})
        self.moroccan_ocr = Mock(**{"read_plate.return_value": OcrPrediction("48021|ب|6", 0.91)})

    def _pipeline(self, enable_moroccan_ocr: bool = True) -> InferencePipeline:
        return InferencePipeline(
            self.detector,
            self.color_estimator,
            self.vehicle_classifier,
            self.default_ocr,
            moroccan_ocr_engine=self.moroccan_ocr if enable_moroccan_ocr else None,
        )

    def test_maarif_uses_moroccan_ocr_and_skips_color_classifier_when_vehicle_missing(self) -> None:
        result = self._pipeline().analyze_jpeg(
            self.jpeg, camera_id="maarif-pilot", image_s3_key="captures/pilot.jpg"
        )

        self.assertEqual(result.analysis.ocr, OcrPrediction("48021|ب|6", 0.91))
        self.assertIsNone(result.analysis.couleur_ia)
        self.assertIsNone(result.analysis.make_model)
        self.color_estimator.estimate.assert_not_called()
        self.vehicle_classifier.classify.assert_not_called()
        self.default_ocr.read_plate.assert_not_called()

    def test_maarif_does_not_use_vehicle_crop_if_no_plate_was_found(self) -> None:
        self.detector.detect.return_value = DetectorResult()

        result = self._pipeline().analyze_jpeg(
            self.jpeg, camera_id="maarif-pilot", image_s3_key="captures/pilot.jpg"
        )

        self.assertEqual(result.analysis.ocr, OcrPrediction(None, None))
        self.default_ocr.read_plate.assert_not_called()
        self.moroccan_ocr.read_plate.assert_not_called()

    def test_other_camera_uses_moroccan_ocr_and_falls_back_to_default_for_synthetic_plates(self) -> None:
        # Moroccan plate succeeds on any camera
        result = self._pipeline(True).analyze_jpeg(
            self.jpeg, camera_id="cam-north", image_s3_key="captures/north.jpg"
        )
        self.assertEqual(result.analysis.ocr, OcrPrediction("48021|ب|6", 0.91))
        self.default_ocr.read_plate.assert_not_called()

        # Non-Moroccan synthetic plate falls back to default OCR
        self.moroccan_ocr.read_plate.return_value = OcrPrediction(None, None)
        fallback = self._pipeline(True).analyze_jpeg(
            self.jpeg, camera_id="cam-north", image_s3_key="captures/north2.jpg"
        )
        self.assertEqual(fallback.analysis.ocr, OcrPrediction("PFA-001", 0.9))
        self.default_ocr.read_plate.assert_called_once()


if __name__ == "__main__":
    unittest.main()
