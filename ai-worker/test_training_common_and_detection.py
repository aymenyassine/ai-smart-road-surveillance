"""Unit tests for training.common, export_vehicle_detector, and train_plate_detector."""

from __future__ import annotations

import contextlib
import hashlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from training.common import (
    DEFAULT_ONNX_OPSET,
    DEFAULT_YOLO_IMAGE_SIZE,
    MissingTrainingDependencyError,
    TrainingConfigError,
    TrainingSecurityError,
    compute_file_sha256,
    copy_file_atomic,
    export_ultralytics_model_to_onnx,
    format_canonical_make_model,
    load_yaml_safe,
    parse_make_model_folder_name,
    resolve_safe_path,
    validate_existing_dir,
    validate_output_dir,
    validate_yolo_dataset_yaml,
    write_json_atomic,
    write_text_atomic,
)
from training.export_vehicle_detector import (
    COCO_VEHICLE_CLASS_MAPPING,
    export_vehicle_detector,
)
from training.train_plate_detector import (
    EXPECTED_PLATE_NAMES,
    PlateTrainingConfig,
    extract_detection_metrics,
    generate_plate_dataset_yaml,
    main as train_plate_main,
    train_plate_detector,
)


class _FakeExportModel:
    """Fake Ultralytics model recording export kwargs and producing a dummy ONNX file."""

    def __init__(self, weights_arg: str, export_dir: Path, payload: bytes = b"ONNX-FAKE-BYTES") -> None:
        self.weights_arg = weights_arg
        self.export_dir = export_dir
        self.payload = payload
        self.export_calls: list[dict[str, object]] = []

    def export(self, **kwargs: object) -> str:
        self.export_calls.append(dict(kwargs))
        self.export_dir.mkdir(parents=True, exist_ok=True)
        out_file = self.export_dir / "exported_model.onnx"
        out_file.write_bytes(self.payload)
        return str(out_file)


class _FakePlateTrainModel:
    """Fake Ultralytics model supporting both .train() and .export()."""

    def __init__(
        self,
        weights_arg: str,
        work_dir: Path,
        metrics_dict: dict[str, float] | None = None,
        onnx_payload: bytes = b"FAKE-PLATE-ONNX-MODEL",
    ) -> None:
        self.weights_arg = weights_arg
        self.work_dir = work_dir
        self.metrics_dict = metrics_dict or {
            "metrics/precision(B)": 0.94,
            "metrics/recall(B)": 0.91,
            "metrics/mAP50(B)": 0.95,
            "metrics/mAP50-95(B)": 0.72,
        }
        self.onnx_payload = onnx_payload
        self.train_calls: list[dict[str, object]] = []
        self.export_calls: list[dict[str, object]] = []
        self.trainer: SimpleNamespace | None = None

    def train(self, **kwargs: object) -> SimpleNamespace:
        self.train_calls.append(dict(kwargs))
        project = Path(str(kwargs["project"]))
        run_name = str(kwargs["name"])
        save_dir = project / run_name
        weights_dir = save_dir / "weights"
        weights_dir.mkdir(parents=True, exist_ok=True)
        best_pt = weights_dir / "best.pt"
        best_pt.write_bytes(b"FAKE-BEST-PT-CHECKPOINT")
        self.trainer = SimpleNamespace(best=best_pt)
        return SimpleNamespace(
            save_dir=save_dir,
            results_dict=dict(self.metrics_dict),
        )

    def export(self, **kwargs: object) -> str:
        self.export_calls.append(dict(kwargs))
        self.work_dir.mkdir(parents=True, exist_ok=True)
        out_file = self.work_dir / "best.onnx"
        out_file.write_bytes(self.onnx_payload)
        return str(out_file)


def _create_plate_dataset_dirs(root: Path, *, with_test: bool = True) -> None:
    (root / "images" / "train").mkdir(parents=True, exist_ok=True)
    (root / "images" / "val").mkdir(parents=True, exist_ok=True)
    if with_test:
        (root / "images" / "test").mkdir(parents=True, exist_ok=True)


class TestPathAndAtomicHelpers(unittest.TestCase):
    def test_resolve_safe_path_valid_and_dot(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            base = Path(tmpdir)
            resolved_sub = resolve_safe_path(base, "nested/model.onnx")
            self.assertEqual(resolved_sub, (base / "nested" / "model.onnx").resolve())

            resolved_dot = resolve_safe_path(base, ".")
            self.assertEqual(resolved_dot, base.resolve())

            inside_abs = (base / "inside.txt").resolve()
            self.assertEqual(resolve_safe_path(base, inside_abs), inside_abs)

    def test_resolve_safe_path_rejects_traversal_absolute_nul_and_empty(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            base = Path(tmpdir)
            invalid_inputs = [
                "../escape",
                "sub/../../escape.txt",
                "/etc/passwd",
                "good\x00evil.txt",
                "",
                "   ",
            ]
            for bad_path in invalid_inputs:
                with self.subTest(bad_path=bad_path):
                    with self.assertRaises(TrainingSecurityError):
                        resolve_safe_path(base, bad_path)

            with self.assertRaises(TrainingSecurityError):
                resolve_safe_path("", "file.txt")

    def test_validate_output_dir_and_existing_dir(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            created = validate_output_dir(root / "out" / "models", create=True, allowed_root=root)
            self.assertTrue(created.is_dir())
            self.assertEqual(validate_existing_dir(created, allowed_root=root), created)

            regular_file = root / "not_a_dir.txt"
            regular_file.write_text("hello", encoding="utf-8")
            with self.assertRaises(TrainingConfigError):
                validate_output_dir(regular_file)
            with self.assertRaises(TrainingConfigError):
                validate_existing_dir(regular_file)
            with self.assertRaises(TrainingConfigError):
                validate_existing_dir(root / "missing_dir")

            with self.assertRaises(TrainingSecurityError):
                validate_output_dir("../outside", allowed_root=root)
            with self.assertRaises(TrainingSecurityError):
                validate_existing_dir("../outside", allowed_root=root)

    def test_atomic_write_json_text_and_copy_with_arabic_utf8_and_no_tmp(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            arabic_plate = "48021|ب|6"

            text_path = write_text_atomic(root / "plate.txt", f"{arabic_plate}\n")
            self.assertEqual(text_path.read_text(encoding="utf-8"), f"{arabic_plate}\n")

            json_path = write_json_atomic(
                root / "meta.json",
                {"matricule": arabic_plate, "marque": "Dacia"},
            )
            raw_json = json_path.read_text(encoding="utf-8")
            self.assertIn(arabic_plate, raw_json)
            self.assertEqual(json.loads(raw_json)["matricule"], arabic_plate)

            copied_path = copy_file_atomic(json_path, root / "copy" / "meta_copy.json")
            self.assertEqual(copied_path.read_bytes(), json_path.read_bytes())
            self.assertEqual(copy_file_atomic(copied_path, copied_path), copied_path)

            with self.assertRaises(TrainingConfigError):
                copy_file_atomic(root / "does_not_exist.bin", root / "out.bin")

            tmp_files = list(root.rglob("*.tmp"))
            self.assertEqual(tmp_files, [])


class TestYamlLoadingAndValidation(unittest.TestCase):
    def _write_valid_yaml(self, dataset_root: Path, yaml_path: Path) -> None:
        _create_plate_dataset_dirs(dataset_root, with_test=True)
        content = (
            "# YOLO dataset configuration\n"
            f"path: {json.dumps(str(dataset_root))}\n"
            "train: images/train\n"
            "val: images/val\n"
            "test: images/test\n"
            "nc: 1\n"
            "names:\n"
            "  0: license_plate\n"
        )
        yaml_path.write_text(content, encoding="utf-8")

    def test_load_yaml_safe_with_pyyaml_and_stdlib_fallback(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            yaml_path = root / "dataset.yaml"
            self._write_valid_yaml(root, yaml_path)

            parsed_default = load_yaml_safe(yaml_path)
            self.assertEqual(parsed_default["train"], "images/train")
            self.assertEqual(parsed_default["nc"], 1)
            self.assertEqual(parsed_default["names"], {0: "license_plate"})

            with mock.patch.dict(sys.modules, {"yaml": None}):
                parsed_fallback = load_yaml_safe(yaml_path)
            self.assertEqual(parsed_fallback["train"], "images/train")
            self.assertEqual(parsed_fallback["val"], "images/val")
            self.assertEqual(parsed_fallback["test"], "images/test")
            self.assertEqual(parsed_fallback["nc"], 1)
            self.assertEqual(parsed_fallback["names"], {0: "license_plate"})

    def test_load_yaml_safe_rejects_python_tags_in_both_modes(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            evil_yaml = Path(tmpdir) / "evil.yaml"
            evil_yaml.write_text(
                "path: !!python/object/apply:os.system ['echo pwned']\n"
                "train: images/train\n"
                "val: images/val\n",
                encoding="utf-8",
            )

            with self.assertRaises(TrainingSecurityError):
                load_yaml_safe(evil_yaml)

            with mock.patch.dict(sys.modules, {"yaml": None}):
                with self.assertRaises(TrainingSecurityError):
                    load_yaml_safe(evil_yaml)

    def test_validate_yolo_dataset_yaml_rejects_traversal_and_class_mismatches(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            workspace = Path(tmpdir)
            dataset_root = workspace / "dataset"
            _create_plate_dataset_dirs(dataset_root, with_test=True)

            # Valid dataset checked both with default loader and stdlib fallback.
            valid_yaml = dataset_root / "plate.yaml"
            self._write_valid_yaml(dataset_root, valid_yaml)
            for use_fallback in (False, True):
                ctx = (
                    mock.patch.dict(sys.modules, {"yaml": None})
                    if use_fallback
                    else contextlib.nullcontext()
                )
                with self.subTest(use_fallback=use_fallback), ctx:
                    cfg = validate_yolo_dataset_yaml(
                        valid_yaml,
                        expected_names={0: "license_plate"},
                        check_dirs_exist=True,
                        allowed_root=workspace,
                    )
                    self.assertEqual(cfg.names, {0: "license_plate"})
                    self.assertEqual(cfg.train_dir, (dataset_root / "images" / "train").resolve())
                    self.assertEqual(cfg.val_dir, (dataset_root / "images" / "val").resolve())
                    self.assertEqual(cfg.test_dir, (dataset_root / "images" / "test").resolve())

            # Path traversal in path / train / val / test.
            traversal_cases = [
                ("path", "../escape_root", "images/train", "images/val", None),
                ("train", ".", "../outside_train", "images/val", None),
                ("val", ".", "images/train", "../../outside_val", None),
                ("test", ".", "images/train", "images/val", "../outside_test"),
            ]
            for case_name, path_val, train_val, val_val, test_val in traversal_cases:
                with self.subTest(traversal_field=case_name):
                    bad_yaml = dataset_root / f"bad_{case_name}.yaml"
                    lines = [
                        f"path: {path_val}",
                        f"train: {train_val}",
                        f"val: {val_val}",
                        "nc: 1",
                        "names:",
                        "  0: license_plate",
                    ]
                    if test_val is not None:
                        lines.insert(3, f"test: {test_val}")
                    bad_yaml.write_text("\n".join(lines) + "\n", encoding="utf-8")
                    with self.assertRaises(TrainingSecurityError):
                        validate_yolo_dataset_yaml(
                            bad_yaml,
                            check_dirs_exist=False,
                            allowed_root=dataset_root,
                        )

            # Inconsistent nc.
            bad_nc_yaml = dataset_root / "bad_nc.yaml"
            bad_nc_yaml.write_text(
                "path: .\n"
                "train: images/train\n"
                "val: images/val\n"
                "nc: 2\n"
                "names:\n"
                "  0: license_plate\n",
                encoding="utf-8",
            )
            with self.assertRaises(TrainingConfigError):
                validate_yolo_dataset_yaml(bad_nc_yaml, check_dirs_exist=True)

            # Inconsistent expected_names.
            with self.assertRaises(TrainingConfigError):
                validate_yolo_dataset_yaml(
                    valid_yaml,
                    expected_names={0: "vehicle"},
                    check_dirs_exist=True,
                )


class TestMakeModelParsing(unittest.TestCase):
    def test_parse_make_model_folder_name_and_format_canonical(self) -> None:
        cases = [
            ("Dacia_Sandero", ("Dacia", "Sandero"), "Dacia|Sandero"),
            ("Dacia__Sandero", ("Dacia", "Sandero"), "Dacia|Sandero"),
            ("Dacia-Sandero", ("Dacia", "Sandero"), "Dacia|Sandero"),
            ("Land_Rover__Range_Rover", ("Land Rover", "Range Rover"), "Land Rover|Range Rover"),
            ("Renault_Clio_5", ("Renault", "Clio 5"), "Renault|Clio 5"),
            ("Mercedes-Benz__Classe_A", ("Mercedes-Benz", "Classe A"), "Mercedes-Benz|Classe A"),
        ]
        for folder_name, expected_pair, expected_canonical in cases:
            with self.subTest(folder_name=folder_name):
                marque, modele = parse_make_model_folder_name(folder_name)
                self.assertEqual((marque, modele), expected_pair)
                self.assertEqual(format_canonical_make_model(marque, modele), expected_canonical)

    def test_parse_and_format_reject_invalid_characters_empty_and_too_long(self) -> None:
        security_invalid_folders = [
            "Dacia/Sandero",
            "Dacia\\Sandero",
            "../Dacia_Sandero",
            "Dacia_..Sandero",
            "Dacia\x00_Sandero",
        ]
        for folder in security_invalid_folders:
            with self.subTest(security_folder=folder):
                with self.assertRaises(TrainingSecurityError):
                    parse_make_model_folder_name(folder)

        config_invalid_folders = [
            "",
            "   ",
            "DaciaOnly",
            "Dacia|San|dero",
            "A" * 33 + "__" + "B" * 33,  # > 64 chars
        ]
        for folder in config_invalid_folders:
            with self.subTest(config_folder=folder):
                with self.assertRaises(TrainingConfigError):
                    parse_make_model_folder_name(folder)

        with self.assertRaises(TrainingConfigError):
            format_canonical_make_model("Dacia|Bad", "Sandero")
        with self.assertRaises(TrainingConfigError):
            format_canonical_make_model("Dacia", "San|dero")
        with self.assertRaises(TrainingSecurityError):
            format_canonical_make_model("Dacia/Bad", "Sandero")
        with self.assertRaises(TrainingSecurityError):
            format_canonical_make_model("Dacia", "..Sandero")
        with self.assertRaises(TrainingConfigError):
            format_canonical_make_model("", "Sandero")
        with self.assertRaises(TrainingConfigError):
            format_canonical_make_model("Dacia", "X" * 65)


class TestOnnxExportAndDetectionTraining(unittest.TestCase):
    def test_export_ultralytics_model_to_onnx_verifies_args_sha256_and_errors(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            payload = b"ONNX-TEST-CONTENT-123456"
            created_models: list[_FakeExportModel] = []

            def fake_factory(weights: str) -> _FakeExportModel:
                model = _FakeExportModel(weights, root / "ultralytics_tmp", payload=payload)
                created_models.append(model)
                return model

            output_onnx = root / "models" / "vehicle_detector.onnx"
            result = export_ultralytics_model_to_onnx(
                "yolo11n.pt",
                output_onnx,
                yolo_factory=fake_factory,
            )

            self.assertEqual(len(created_models), 1)
            self.assertEqual(created_models[0].weights_arg, "yolo11n.pt")
            self.assertEqual(
                created_models[0].export_calls,
                [
                    {
                        "format": "onnx",
                        "imgsz": DEFAULT_YOLO_IMAGE_SIZE,
                        "opset": DEFAULT_ONNX_OPSET,
                        "simplify": True,
                        "dynamic": False,
                        "half": False,
                        "nms": False,
                    }
                ],
            )
            self.assertTrue(output_onnx.is_file())
            self.assertEqual(result.output_path, output_onnx.resolve())
            self.assertEqual(result.file_size_bytes, len(payload))
            expected_sha = hashlib.sha256(payload).hexdigest()
            self.assertEqual(result.sha256, expected_sha)
            self.assertEqual(compute_file_sha256(output_onnx), expected_sha)
            self.assertEqual(list(output_onnx.parent.glob("*.tmp")), [])

            # Missing ultralytics dependency raises MissingTrainingDependencyError.
            with mock.patch.dict(sys.modules, {"ultralytics": None}):
                with self.assertRaises(MissingTrainingDependencyError):
                    export_ultralytics_model_to_onnx("yolo11n.pt", root / "missing_dep.onnx")

            # Unauthorized / non-.pt weights rejected.
            with self.assertRaises(TrainingSecurityError):
                export_ultralytics_model_to_onnx(
                    "untrusted_weights.pkl",
                    root / "bad.onnx",
                    yolo_factory=fake_factory,
                )
            with self.assertRaises(TrainingConfigError):
                export_ultralytics_model_to_onnx(
                    "unknown_local_model.pt",
                    root / "bad.onnx",
                    yolo_factory=fake_factory,
                )

    def test_export_vehicle_detector_generates_onnx_meta_and_blocks_traversal(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            models_dir = root / "models"
            payload = b"VEHICLE-DETECTOR-ONNX"

            def fake_factory(weights: str) -> _FakeExportModel:
                return _FakeExportModel(weights, root / "scratch", payload=payload)

            summary = export_vehicle_detector(
                weights="yolo11n.pt",
                output_dir=models_dir,
                allowed_root=root,
                yolo_factory=fake_factory,
            )

            expected_classes = {2: "VOITURE", 3: "MOTO", 5: "BUS", 7: "CAMION"}
            self.assertEqual(COCO_VEHICLE_CLASS_MAPPING, expected_classes)
            self.assertEqual(summary.coco_vehicle_classes, expected_classes)
            self.assertEqual(summary.export_result.output_path, (models_dir / "vehicle_detector.onnx").resolve())
            self.assertEqual(summary.meta_path, (models_dir / "vehicle_detector_meta.json").resolve())
            self.assertTrue(summary.export_result.output_path.is_file())
            self.assertIsNotNone(summary.meta_path)
            assert summary.meta_path is not None
            self.assertTrue(summary.meta_path.is_file())

            meta_data = json.loads(summary.meta_path.read_text(encoding="utf-8"))
            self.assertEqual(meta_data["model_type"], "vehicle_detector")
            self.assertEqual(meta_data["imgsz"], 640)
            self.assertEqual(meta_data["opset"], 17)
            self.assertEqual(meta_data["sha256"], hashlib.sha256(payload).hexdigest())
            self.assertEqual(
                meta_data["coco_vehicle_classes"],
                {"2": "VOITURE", "3": "MOTO", "5": "BUS", "7": "CAMION"},
            )

            with self.assertRaises(TrainingSecurityError):
                export_vehicle_detector(
                    output_dir=models_dir,
                    output_filename="../escape.onnx",
                    yolo_factory=fake_factory,
                )

    def test_generate_plate_dataset_yaml_and_cli_generate_yaml_only(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            dataset_dir = root / "plates_ds"
            _create_plate_dataset_dirs(dataset_dir, with_test=True)

            yaml_path = generate_plate_dataset_yaml(dataset_dir, dataset_dir / "plate.yaml")
            cfg = validate_yolo_dataset_yaml(yaml_path, expected_names={0: "license_plate"})
            self.assertEqual(cfg.names, EXPECTED_PLATE_NAMES)
            self.assertEqual(cfg.names, {0: "license_plate"})
            self.assertIsNotNone(cfg.test_dir)

            # CLI --generate-yaml-only
            cli_yaml_target = dataset_dir / "cli_plate.yaml"
            stdout_buf = io.StringIO()
            with contextlib.redirect_stdout(stdout_buf):
                exit_code = train_plate_main(
                    [
                        "--dataset-dir",
                        str(dataset_dir),
                        "--data-yaml",
                        str(cli_yaml_target),
                        "--generate-yaml-only",
                    ]
                )
            self.assertEqual(exit_code, 0)
            self.assertTrue(cli_yaml_target.is_file())
            cli_payload = json.loads(stdout_buf.getvalue())
            self.assertEqual(Path(cli_payload["yaml_path"]), cli_yaml_target.resolve())

            # CLI --generate-yaml-only without --dataset-dir returns 1
            stderr_buf = io.StringIO()
            with contextlib.redirect_stderr(stderr_buf):
                bad_exit = train_plate_main(["--generate-yaml-only"])
            self.assertEqual(bad_exit, 1)

    def test_extract_detection_metrics_and_train_plate_detector(self) -> None:
        # extract_detection_metrics from mapping, results_dict, box attributes, and None
        self.assertEqual(extract_detection_metrics(None), {})
        from_dict = extract_detection_metrics(
            {
                "metrics/precision(B)": 0.91,
                "metrics/recall(B)": 0.88,
                "metrics/mAP50(B)": 0.93,
                "metrics/mAP50-95(B)": float("nan"),
            }
        )
        self.assertEqual(from_dict, {"precision": 0.91, "recall": 0.88, "map50": 0.93})

        from_box = extract_detection_metrics(
            SimpleNamespace(
                results_dict={},
                box=SimpleNamespace(mp=0.85, mr=0.80, map50=0.87, map=0.61),
            )
        )
        self.assertEqual(
            from_box,
            {"precision": 0.85, "recall": 0.80, "map50": 0.87, "map50_95": 0.61},
        )

        # Full train_plate_detector with mocked yolo_factory
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            dataset_dir = root / "plates_ds"
            _create_plate_dataset_dirs(dataset_dir, with_test=False)
            yaml_path = generate_plate_dataset_yaml(dataset_dir, dataset_dir / "plate.yaml")

            created: list[_FakePlateTrainModel] = []
            onnx_bytes = b"EXPORTED-PLATE-DETECTOR-ONNX"

            def fake_factory(weights: str) -> _FakePlateTrainModel:
                model = _FakePlateTrainModel(weights, root / "export_tmp", onnx_payload=onnx_bytes)
                created.append(model)
                return model

            config = PlateTrainingConfig(
                data_yaml=yaml_path,
                base_model="yolo11n.pt",
                output_dir=root / "models",
                project_dir=root / "runs",
                run_name="maarif_plate_v1",
                epochs=5,
                batch=8,
                imgsz=640,
            )
            result = train_plate_detector(config, yolo_factory=fake_factory)

            # First call trains base model, second call exports best.pt.
            self.assertEqual(len(created), 2)
            self.assertEqual(created[0].weights_arg, "yolo11n.pt")
            self.assertEqual(len(created[0].train_calls), 1)
            self.assertEqual(created[0].train_calls[0]["epochs"], 5)
            self.assertEqual(created[0].train_calls[0]["imgsz"], 640)

            self.assertEqual(Path(created[1].weights_arg), result.best_weights_path)
            self.assertEqual(created[1].export_calls[0]["nms"], False)
            self.assertEqual(created[1].export_calls[0]["opset"], DEFAULT_ONNX_OPSET)

            expected_onnx = (root / "models" / "plate_detector.onnx").resolve()
            self.assertEqual(result.export_result.output_path, expected_onnx)
            self.assertTrue(expected_onnx.is_file())
            self.assertEqual(result.export_result.sha256, hashlib.sha256(onnx_bytes).hexdigest())
            self.assertEqual(result.metrics["map50"], 0.95)
            self.assertIsNotNone(result.metrics_path)
            assert result.metrics_path is not None
            self.assertTrue(result.metrics_path.is_file())

            saved_metrics = json.loads(result.metrics_path.read_text(encoding="utf-8"))
            self.assertEqual(saved_metrics["model_type"], "plate_detector")
            self.assertEqual(saved_metrics["expected_names"], {"0": "license_plate"})
            self.assertEqual(saved_metrics["metrics"]["precision"], 0.94)


if __name__ == "__main__":
    unittest.main()
