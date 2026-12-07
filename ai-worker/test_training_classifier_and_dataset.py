"""Unit tests for training.train_vehicle_classifier and training.dataset_tools."""

from __future__ import annotations

import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from PIL import Image

from app.vehicle_classifier import load_classifier_labels
from training.common import TrainingConfigError, TrainingSecurityError
from training.dataset_tools import (
    audit_plate_dataset,
    generate_sample_dataset_manifest,
    split_classification_dataset,
)
from training.train_vehicle_classifier import (
    ClassifierTrainingConfig,
    scan_classification_dataset,
    train_vehicle_classifier,
    verify_model_labels_alignment,
    write_and_verify_classifier_labels,
)


def _write_valid_jpeg(path: Path, color: tuple[int, int, int] = (40, 120, 200)) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (32, 32), color=color).save(path, format="JPEG")
    return path


def _populate_classification_split_dataset(
    root: Path,
    classes: dict[str, tuple[int, int]],
) -> None:
    """Create train/ and val/ folders with the requested image counts per class."""
    for folder_name, (train_n, val_n) in classes.items():
        train_dir = root / "train" / folder_name
        val_dir = root / "val" / folder_name
        train_dir.mkdir(parents=True, exist_ok=True)
        val_dir.mkdir(parents=True, exist_ok=True)
        for idx in range(train_n):
            _write_valid_jpeg(train_dir / f"img_{idx:02d}.jpg")
        for idx in range(val_n):
            _write_valid_jpeg(val_dir / f"val_{idx:02d}.jpg")


def _populate_valid_plate_dataset(root: Path) -> None:
    for split, count in (("train", 2), ("val", 1), ("test", 1)):
        img_dir = root / "images" / split
        lbl_dir = root / "labels" / split
        img_dir.mkdir(parents=True, exist_ok=True)
        lbl_dir.mkdir(parents=True, exist_ok=True)
        for idx in range(count):
            stem = f"{split}_{idx:02d}"
            _write_valid_jpeg(img_dir / f"{stem}.jpg")
            (lbl_dir / f"{stem}.txt").write_text(
                "0 0.5000 0.6000 0.2500 0.1000\n",
                encoding="utf-8",
            )


class _FakeClassifierModel:
    """Fake Ultralytics YOLO11-cls model supporting .train(), .names, and .export()."""

    def __init__(
        self,
        weights_arg: str,
        work_dir: Path,
        names: dict[int, str],
        onnx_payload: bytes = b"FAKE-CLASSIFIER-ONNX-BYTES",
    ) -> None:
        self.weights_arg = weights_arg
        self.work_dir = work_dir
        self.names = dict(names)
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
        best_pt.write_bytes(b"FAKE-CLS-BEST-PT")
        self.trainer = SimpleNamespace(best=best_pt)
        return SimpleNamespace(
            save_dir=save_dir,
            results_dict={
                "metrics/accuracy_top1": 0.9375,
                "metrics/accuracy_top5": 0.9912,
            },
        )

    def export(self, **kwargs: object) -> str:
        self.export_calls.append(dict(kwargs))
        self.work_dir.mkdir(parents=True, exist_ok=True)
        out_file = self.work_dir / "best.onnx"
        out_file.write_bytes(self.onnx_payload)
        return str(out_file)


class TestVehicleClassifierTraining(unittest.TestCase):
    def test_scan_classification_dataset_deterministic_order_and_validations(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            dataset_dir = Path(tmpdir) / "cls_ds"
            _populate_classification_split_dataset(
                dataset_dir,
                {
                    "Renault_Clio_5": (3, 1),
                    "Dacia_Sandero": (2, 2),
                    "Mercedes-Benz__Classe_A": (4, 1),
                },
            )

            summary = scan_classification_dataset(dataset_dir)
            expected_folders = ["Dacia_Sandero", "Mercedes-Benz__Classe_A", "Renault_Clio_5"]
            self.assertEqual(
                [summary.index_to_folder[i] for i in range(3)],
                expected_folders,
            )
            self.assertEqual(
                summary.folder_to_index,
                {
                    "Dacia_Sandero": 0,
                    "Mercedes-Benz__Classe_A": 1,
                    "Renault_Clio_5": 2,
                },
            )
            self.assertEqual(
                summary.index_to_label,
                {
                    0: "Dacia|Sandero",
                    1: "Mercedes-Benz|Classe A",
                    2: "Renault|Clio 5",
                },
            )
            self.assertEqual(summary.train_counts["Dacia_Sandero"], 2)
            self.assertEqual(summary.val_counts["Renault_Clio_5"], 1)

    def test_scan_classification_dataset_rejects_edge_cases(self) -> None:
        # < 2 classes
        with tempfile.TemporaryDirectory() as tmpdir:
            ds = Path(tmpdir) / "one_class"
            _populate_classification_split_dataset(ds, {"Dacia_Sandero": (2, 1)})
            with self.assertRaises(TrainingConfigError):
                scan_classification_dataset(ds)

        # train / val mismatch
        with tempfile.TemporaryDirectory() as tmpdir:
            ds = Path(tmpdir) / "mismatch"
            _populate_classification_split_dataset(
                ds,
                {"Dacia_Sandero": (2, 1), "Renault_Clio_5": (2, 1)},
            )
            _write_valid_jpeg(ds / "val" / "Peugeot_208" / "extra.jpg")
            with self.assertRaises(TrainingConfigError):
                scan_classification_dataset(ds)

        # empty class in val/
        with tempfile.TemporaryDirectory() as tmpdir:
            ds = Path(tmpdir) / "empty_class"
            _populate_classification_split_dataset(
                ds,
                {"Dacia_Sandero": (2, 1), "Renault_Clio_5": (2, 0)},
            )
            with self.assertRaises(TrainingConfigError):
                scan_classification_dataset(ds)

        # duplicate canonical label (Dacia_Sandero + Dacia__Sandero)
        with tempfile.TemporaryDirectory() as tmpdir:
            ds = Path(tmpdir) / "duplicate_canonical"
            _populate_classification_split_dataset(
                ds,
                {"Dacia_Sandero": (2, 1), "Dacia__Sandero": (2, 1)},
            )
            with self.assertRaises(TrainingConfigError):
                scan_classification_dataset(ds)

    def test_verify_model_labels_alignment_and_write_roundtrip(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            ds = root / "cls_ds"
            _populate_classification_split_dataset(
                ds,
                {"Dacia_Sandero": (2, 1), "Renault_Clio_5": (2, 1)},
            )
            summary = scan_classification_dataset(ds)

            aligned_from_folders = verify_model_labels_alignment(
                {0: "Dacia_Sandero", 1: "Renault_Clio_5"},
                summary,
            )
            self.assertEqual(
                aligned_from_folders,
                {"0": "Dacia|Sandero", "1": "Renault|Clio 5"},
            )

            aligned_from_canonical = verify_model_labels_alignment(
                ["Dacia|Sandero", "Renault|Clio 5"],
                summary,
            )
            self.assertEqual(aligned_from_canonical, aligned_from_folders)

            labels_path = write_and_verify_classifier_labels(
                root / "models" / "vehicle_classifier_labels.json",
                aligned_from_folders,
            )
            reloaded = load_classifier_labels(labels_path)
            self.assertEqual(
                reloaded,
                {0: ("Dacia", "Sandero"), 1: ("Renault", "Clio 5")},
            )

            # Swapped order must fail.
            with self.assertRaises(TrainingConfigError):
                verify_model_labels_alignment(
                    {0: "Renault_Clio_5", 1: "Dacia_Sandero"},
                    summary,
                )

            # Divergent class name must fail.
            with self.assertRaises(TrainingConfigError):
                verify_model_labels_alignment(
                    {0: "Dacia_Sandero", 1: "Peugeot_208"},
                    summary,
                )

    def test_train_vehicle_classifier_with_mocked_yolo_factory(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            ds = root / "cls_ds"
            _populate_classification_split_dataset(
                ds,
                {"Dacia_Sandero": (3, 1), "Renault_Clio_5": (3, 1)},
            )
            expected_names = {0: "Dacia_Sandero", 1: "Renault_Clio_5"}
            onnx_payload = b"CLASSIFIER-ONNX-PAYLOAD"
            created: list[_FakeClassifierModel] = []

            def fake_factory(weights: str) -> _FakeClassifierModel:
                model = _FakeClassifierModel(
                    weights,
                    root / "export_scratch",
                    names=expected_names,
                    onnx_payload=onnx_payload,
                )
                created.append(model)
                return model

            config = ClassifierTrainingConfig(
                dataset_dir=ds,
                base_model="yolo11n-cls.pt",
                project_dir=root / "runs",
                run_name="maarif_cls_v1",
                output_dir=root / "models",
                epochs=5,
                imgsz=224,
                batch=16,
            )
            result = train_vehicle_classifier(config, yolo_factory=fake_factory)

            # Calls: base model for train, best.pt for names check, best.pt for ONNX export.
            self.assertEqual(len(created), 3)
            self.assertEqual(created[0].train_calls[0]["imgsz"], 224)
            self.assertEqual(created[0].train_calls[0]["epochs"], 5)
            self.assertEqual(created[2].export_calls[0]["imgsz"], 224)
            self.assertEqual(created[2].export_calls[0]["nms"], False)

            onnx_path = Path(result.output_onnx_path)
            labels_path = Path(result.labels_json_path)
            metrics_path = Path(result.metrics_json_path or "")
            self.assertTrue(onnx_path.is_file())
            self.assertTrue(labels_path.is_file())
            self.assertTrue(metrics_path.is_file())
            self.assertEqual(onnx_path.name, "vehicle_classifier.onnx")
            self.assertEqual(labels_path.name, "vehicle_classifier_labels.json")
            self.assertEqual(result.num_classes, 2)
            self.assertEqual(result.labels, {"0": "Dacia|Sandero", "1": "Renault|Clio 5"})
            self.assertEqual(result.metrics["top1_accuracy"], 0.9375)
            self.assertEqual(result.metrics["top5_accuracy"], 0.9912)
            self.assertEqual(result.onnx_sha256, hashlib.sha256(onnx_payload).hexdigest())
            self.assertEqual(
                load_classifier_labels(labels_path),
                {0: ("Dacia", "Sandero"), 1: ("Renault", "Clio 5")},
            )


class TestDatasetTools(unittest.TestCase):
    def test_split_classification_dataset_deterministic_zero_leakage_and_security(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            source_dir = root / "raw_dataset"
            for folder_name, count in (("Dacia_Sandero", 10), ("Renault_Clio_5", 10), ("Peugeot_208", 2)):
                for idx in range(count):
                    _write_valid_jpeg(source_dir / folder_name / f"car_{idx:02d}.jpg")

            out_a = root / "split_a"
            out_b = root / "split_b"
            report_a = split_classification_dataset(
                source_dir,
                out_a,
                train_ratio=0.70,
                val_ratio=0.20,
                test_ratio=0.10,
                seed=123,
                verify_images=True,
            )
            report_b = split_classification_dataset(
                source_dir,
                out_b,
                train_ratio=0.70,
                val_ratio=0.20,
                test_ratio=0.10,
                seed=123,
                verify_images=True,
            )

            self.assertEqual(report_a.classes, report_b.classes)
            self.assertEqual(report_a.total_images, 22)

            for folder_name, expected_total in (("Dacia_Sandero", 10), ("Renault_Clio_5", 10), ("Peugeot_208", 2)):
                train_a = {p.name for p in (out_a / "train" / folder_name).glob("*.jpg")}
                val_a = {p.name for p in (out_a / "val" / folder_name).glob("*.jpg")}
                test_dir_a = out_a / "test" / folder_name
                test_a = {p.name for p in test_dir_a.glob("*.jpg")} if test_dir_a.is_dir() else set()

                train_b = {p.name for p in (out_b / "train" / folder_name).glob("*.jpg")}
                val_b = {p.name for p in (out_b / "val" / folder_name).glob("*.jpg")}
                test_dir_b = out_b / "test" / folder_name
                test_b = {p.name for p in test_dir_b.glob("*.jpg")} if test_dir_b.is_dir() else set()

                # Determinism across runs with same seed.
                self.assertEqual(train_a, train_b)
                self.assertEqual(val_a, val_b)
                self.assertEqual(test_a, test_b)

                # Zero leakage between splits.
                self.assertEqual(train_a & val_a, set())
                self.assertEqual(val_a & test_a, set())
                self.assertEqual(train_a & test_a, set())
                self.assertEqual(len(train_a | val_a | test_a), expected_total)

                # At least 1 image in train and val per class.
                self.assertGreaterEqual(len(train_a), 1)
                self.assertGreaterEqual(len(val_a), 1)

            # Reject output_dir inside source_dir or equal to source_dir.
            with self.assertRaises(TrainingSecurityError):
                split_classification_dataset(source_dir, source_dir / "nested_out")
            with self.assertRaises(TrainingSecurityError):
                split_classification_dataset(source_dir, source_dir)

            # Reject corrupt image when verify_images=True.
            corrupt_src = root / "corrupt_src"
            _write_valid_jpeg(corrupt_src / "Dacia_Sandero" / "ok.jpg")
            (corrupt_src / "Dacia_Sandero" / "broken.jpg").write_bytes(b"not-a-valid-jpeg")
            with self.assertRaises(TrainingConfigError):
                split_classification_dataset(
                    corrupt_src,
                    root / "corrupt_out",
                    verify_images=True,
                )

    def test_audit_plate_dataset_valid_and_all_failure_modes(self) -> None:
        # 1. Valid dataset
        with tempfile.TemporaryDirectory() as tmpdir:
            ds = Path(tmpdir) / "valid_plates"
            _populate_valid_plate_dataset(ds)
            report = audit_plate_dataset(ds, verify_images=True)
            self.assertTrue(report.valid)
            self.assertEqual(report.split_image_counts, {"train": 2, "val": 1, "test": 1})
            self.assertEqual(report.split_label_counts, {"train": 2, "val": 1, "test": 1})
            self.assertEqual(report.total_boxes, 4)
            self.assertEqual(report.missing_label_files, [])
            self.assertEqual(report.orphan_label_files, [])
            self.assertEqual(report.corrupt_images, [])
            self.assertEqual(report.invalid_label_lines, [])

        # 2. Missing label, orphan label, class != 0, out-of-range coords, w <= 0, malformed line, corrupt image
        with tempfile.TemporaryDirectory() as tmpdir:
            ds = Path(tmpdir) / "broken_plates"
            _populate_valid_plate_dataset(ds)

            # Missing label
            _write_valid_jpeg(ds / "images" / "train" / "no_label.jpg")
            # Orphan label
            (ds / "labels" / "val" / "orphan_only.txt").write_text(
                "0 0.5 0.5 0.2 0.1\n",
                encoding="utf-8",
            )
            # Invalid label lines: class != 0, cx > 1, w <= 0, malformed field count
            (ds / "labels" / "train" / "train_00.txt").write_text(
                "\n".join(
                    [
                        "2 0.5 0.5 0.2 0.1",
                        "0 1.2 0.5 0.2 0.1",
                        "0 0.5 0.5 0.0 0.1",
                        "0 0.5 0.5",
                    ]
                )
                + "\n",
                encoding="utf-8",
            )
            # Corrupt image
            (ds / "images" / "test" / "test_00.jpg").write_bytes(b"corrupted-jpeg-payload")

            report = audit_plate_dataset(ds, verify_images=True)
            self.assertFalse(report.valid)
            self.assertIn("labels/train/no_label.txt", report.missing_label_files)
            self.assertIn("labels/val/orphan_only.txt", report.orphan_label_files)
            self.assertIn("images/test/test_00.jpg", report.corrupt_images)
            self.assertEqual(len(report.invalid_label_lines), 4)
            joined_errors = "\n".join(report.invalid_label_lines)
            self.assertIn("unexpected class_id 2", joined_errors)
            self.assertIn("outside [0, 1]", joined_errors)
            self.assertIn("outside (0, 1]", joined_errors)
            self.assertIn("expected 5 fields", joined_errors)

    def test_generate_sample_dataset_manifest_classification_and_plate(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)

            # Classification mode
            cls_dir = root / "cls_ds"
            _populate_classification_split_dataset(
                cls_dir,
                {"Dacia_Sandero": (2, 1), "Renault_Clio_5": (3, 2)},
            )
            cls_manifest_path = root / "manifests" / "cls_manifest.json"
            cls_manifest = generate_sample_dataset_manifest(
                cls_dir,
                cls_manifest_path,
                dataset_type="classification",
            )
            self.assertEqual(cls_manifest.dataset_type, "classification")
            self.assertTrue(cls_manifest_path.is_file())
            cls_json = json.loads(cls_manifest_path.read_text(encoding="utf-8"))
            self.assertEqual(cls_json["summary"]["layout"], "split")
            self.assertEqual(cls_json["summary"]["num_classes"], 2)
            self.assertEqual(cls_json["summary"]["total_images"], 8)
            self.assertEqual(
                cls_json["summary"]["canonical_labels"],
                {"Dacia_Sandero": "Dacia|Sandero", "Renault_Clio_5": "Renault|Clio 5"},
            )

            # Plate mode
            plate_dir = root / "plate_ds"
            _populate_valid_plate_dataset(plate_dir)
            plate_manifest_path = root / "manifests" / "plate_manifest.json"
            plate_manifest = generate_sample_dataset_manifest(
                plate_dir,
                plate_manifest_path,
                dataset_type="plate",
            )
            self.assertEqual(plate_manifest.dataset_type, "plate")
            self.assertTrue(plate_manifest_path.is_file())
            plate_json = json.loads(plate_manifest_path.read_text(encoding="utf-8"))
            self.assertTrue(plate_json["summary"]["valid"])
            self.assertEqual(plate_json["summary"]["total_boxes"], 4)

            # Invalid dataset_type
            with self.assertRaises(TrainingConfigError):
                generate_sample_dataset_manifest(
                    cls_dir,
                    root / "bad.json",
                    dataset_type="unknown",
                )


if __name__ == "__main__":
    unittest.main()
