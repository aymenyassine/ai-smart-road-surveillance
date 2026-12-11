"""Regression tests for optional CUDA inference and automatic CPU fallback."""

from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, call, patch

from app.detector import YoloOnnxDetector
from app.ocr_engine import RapidOcrEngine
from app.onnx_runtime import create_onnx_session
from app.vehicle_classifier import VehicleClassifier


CUDA = "CUDAExecutionProvider"
CPU = "CPUExecutionProvider"


class OnnxRuntimeTests(unittest.TestCase):
    def setUp(self) -> None:
        self.ort = Mock()
        self.session = self.ort.InferenceSession.return_value
        dependency = patch.dict(sys.modules, {"onnxruntime": self.ort})
        dependency.start()
        self.addCleanup(dependency.stop)
        self.model_path = Path("model.onnx")

    def test_cuda_is_preferred_when_available(self) -> None:
        self.ort.get_available_providers.return_value = [CPU, CUDA]
        self.session.get_providers.return_value = [CUDA, CPU]

        self.assertIs(create_onnx_session(self.model_path), self.session)
        self.ort.InferenceSession.assert_called_once_with(str(self.model_path), providers=[CUDA, CPU])

    def test_cpu_only_runtime_does_not_request_cuda(self) -> None:
        self.ort.get_available_providers.return_value = [CPU]
        self.session.get_providers.return_value = [CPU]

        self.assertIs(create_onnx_session(self.model_path), self.session)
        self.ort.InferenceSession.assert_called_once_with(str(self.model_path), providers=[CPU])

    def test_cuda_initialization_error_retries_with_cpu(self) -> None:
        self.ort.get_available_providers.return_value = [CUDA, CPU]
        self.session.get_providers.return_value = [CPU]
        self.ort.InferenceSession.side_effect = [RuntimeError("CUDA initialization failed"), self.session]

        self.assertIs(create_onnx_session(self.model_path), self.session)
        self.assertEqual(
            self.ort.InferenceSession.call_args_list,
            [
                call(str(self.model_path), providers=[CUDA, CPU]),
                call(str(self.model_path), providers=[CPU]),
            ],
        )

    def test_all_three_models_use_automatic_provider_selection(self) -> None:
        self.ort.get_available_providers.return_value = [CUDA, CPU]
        self.session.get_providers.return_value = [CUDA, CPU]
        with tempfile.TemporaryDirectory() as directory:
            models_dir = Path(directory).resolve()
            model_filenames = (
                "vehicle_detector.onnx",
                "plate_detector.onnx",
                "vehicle_classifier.onnx",
            )
            for filename in model_filenames:
                (models_dir / filename).touch()
            (models_dir / "vehicle_classifier_labels.json").write_text(
                '{"0": "Renault|Clio"}', encoding="utf-8",
            )

            detector = YoloOnnxDetector(models_dir)
            classifier = VehicleClassifier(models_dir)
            self.assertTrue(detector.vehicle_model_loaded)
            self.assertTrue(detector.plate_model_loaded)
            self.assertTrue(classifier.is_loaded)
            self.assertEqual(
                self.ort.InferenceSession.call_args_list,
                [
                    call(str(models_dir / filename), providers=[CUDA, CPU])
                    for filename in model_filenames
                ],
            )


class RapidOcrRuntimeTests(unittest.TestCase):
    def setUp(self) -> None:
        self.ort = Mock()
        self.rapidocr = Mock()
        self.recognizer = self.rapidocr.RapidOCR.return_value
        self.recognizer.return_value = ([("PFA-001", 0.9)], None)
        dependency = patch.dict(
            sys.modules, {"onnxruntime": self.ort, "rapidocr_onnxruntime": self.rapidocr},
        )
        dependency.start()
        self.addCleanup(dependency.stop)

    def test_uses_cuda_for_each_ocr_stage_when_available(self) -> None:
        self.ort.get_available_providers.return_value = [CUDA, CPU]

        self.assertEqual(RapidOcrEngine().read_plate(object()).matricule_lu, "PFA-001")
        self.rapidocr.RapidOCR.assert_called_once_with(
            det_use_cuda=True, cls_use_cuda=True, rec_use_cuda=True,
        )

    def test_uses_cpu_when_cuda_is_unavailable(self) -> None:
        self.ort.get_available_providers.return_value = [CPU]

        self.assertEqual(RapidOcrEngine().read_plate(object()).matricule_lu, "PFA-001")
        self.rapidocr.RapidOCR.assert_called_once_with()

    def test_cuda_initialization_error_retries_with_cpu(self) -> None:
        self.ort.get_available_providers.return_value = [CUDA, CPU]
        self.rapidocr.RapidOCR.side_effect = [RuntimeError("CUDA initialization failed"), self.recognizer]

        self.assertEqual(RapidOcrEngine().read_plate(object()).matricule_lu, "PFA-001")
        self.assertEqual(
            self.rapidocr.RapidOCR.call_args_list,
            [call(det_use_cuda=True, cls_use_cuda=True, rec_use_cuda=True), call()],
        )


if __name__ == "__main__":
    unittest.main()
