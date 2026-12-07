"""Train a YOLO11 license plate detector and export it to ONNX for ai-worker."""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

if __package__ in (None, ""):
    _AI_WORKER_DIR = Path(__file__).resolve().parent.parent
    if str(_AI_WORKER_DIR) not in sys.path:
        sys.path.insert(0, str(_AI_WORKER_DIR))

from app.detector import PLATE_CLASS_ID, YOLO_INPUT_SIZE
from training.common import (
    DEFAULT_MODELS_DIR,
    DEFAULT_ONNX_OPSET,
    MissingTrainingDependencyError,
    OnnxExportResult,
    TrainingConfigError,
    TrainingSecurityError,
    export_ultralytics_model_to_onnx,
    import_ultralytics_yolo,
    resolve_safe_path,
    resolve_weights_argument,
    validate_existing_dir,
    validate_output_dir,
    validate_run_name,
    validate_yolo_dataset_yaml,
    write_json_atomic,
    write_text_atomic,
)

DEFAULT_PLATE_BASE_MODEL: str = "yolo11n.pt"
DEFAULT_PLATE_OUTPUT_FILENAME: str = "plate_detector.onnx"
DEFAULT_PLATE_METRICS_FILENAME: str = "plate_detector_metrics.json"
PLATE_CLASS_NAME: str = "license_plate"
EXPECTED_PLATE_NAMES: dict[int, str] = {PLATE_CLASS_ID: PLATE_CLASS_NAME}

DEFAULT_PLATE_EPOCHS: int = 50
DEFAULT_PLATE_BATCH: int = 16
DEFAULT_PLATE_PATIENCE: int = 15
DEFAULT_PLATE_WORKERS: int = 4
DEFAULT_PLATE_SEED: int = 42
DEFAULT_PLATE_RUN_NAME: str = "plate_detector"
DEFAULT_PLATE_PROJECT_DIR: Path = (
    Path(__file__).resolve().parent.parent / "runs" / "plate_detector"
)

_METRIC_KEY_ALIASES: dict[str, tuple[str, ...]] = {
    "precision": ("metrics/precision(B)", "precision", "mp"),
    "recall": ("metrics/recall(B)", "recall", "mr"),
    "map50": ("metrics/mAP50(B)", "map50", "mAP50"),
    "map50_95": ("metrics/mAP50-95(B)", "map50_95", "mAP50-95", "map"),
}


@dataclass(frozen=True)
class PlateTrainingConfig:
    """Configuration for YOLO11 license plate detector fine-tuning and ONNX export."""

    data_yaml: Path
    base_model: str = DEFAULT_PLATE_BASE_MODEL
    output_dir: Path = DEFAULT_MODELS_DIR
    output_filename: str = DEFAULT_PLATE_OUTPUT_FILENAME
    metrics_filename: str | None = DEFAULT_PLATE_METRICS_FILENAME
    project_dir: Path = DEFAULT_PLATE_PROJECT_DIR
    run_name: str = DEFAULT_PLATE_RUN_NAME
    epochs: int = DEFAULT_PLATE_EPOCHS
    imgsz: int = YOLO_INPUT_SIZE
    batch: int = DEFAULT_PLATE_BATCH
    device: str | None = None
    patience: int = DEFAULT_PLATE_PATIENCE
    workers: int = DEFAULT_PLATE_WORKERS
    seed: int = DEFAULT_PLATE_SEED
    opset: int = DEFAULT_ONNX_OPSET
    simplify: bool = True
    verify_onnx: bool = False


@dataclass(frozen=True)
class PlateTrainingResult:
    """Result of license plate detector training and ONNX export."""

    dataset_yaml: Path
    base_model: str
    best_weights_path: Path
    export_result: OnnxExportResult
    metrics: dict[str, float]
    metrics_path: Path | None
    run_name: str
    epochs: int
    trained_at: str

    def to_dict(self) -> dict[str, object]:
        """Serialize the training and export result into a JSON-compatible dictionary."""
        return {
            "model_type": "plate_detector",
            "dataset_yaml": str(self.dataset_yaml),
            "base_model": self.base_model,
            "best_weights_path": str(self.best_weights_path),
            "output_path": str(self.export_result.output_path),
            "metrics_path": str(self.metrics_path) if self.metrics_path is not None else None,
            "run_name": self.run_name,
            "epochs": self.epochs,
            "imgsz": self.export_result.imgsz,
            "opset": self.export_result.opset,
            "simplify": self.export_result.simplify,
            "dynamic": False,
            "half": False,
            "nms": False,
            "file_size_bytes": self.export_result.file_size_bytes,
            "sha256": self.export_result.sha256,
            "expected_names": {
                str(class_id): label for class_id, label in EXPECTED_PLATE_NAMES.items()
            },
            "metrics": dict(self.metrics),
            "trained_at": self.trained_at,
        }


def generate_plate_dataset_yaml(
    dataset_dir: Path | str,
    output_yaml_path: Path | str,
    *,
    train_subdir: str = "images/train",
    val_subdir: str = "images/val",
    test_subdir: str | None = "images/test",
) -> Path:
    """Generate and validate a YOLO dataset YAML confined to dataset_dir."""
    resolved_dataset_dir = validate_existing_dir(dataset_dir, field_name="dataset_dir")
    train_dir = resolve_safe_path(resolved_dataset_dir, train_subdir, field_name="train_subdir")
    val_dir = resolve_safe_path(resolved_dataset_dir, val_subdir, field_name="val_subdir")

    if not train_dir.is_dir():
        raise TrainingConfigError(f"Training images directory not found: '{train_dir}'.")
    if not val_dir.is_dir():
        raise TrainingConfigError(f"Validation images directory not found: '{val_dir}'.")

    rel_train = train_dir.relative_to(resolved_dataset_dir).as_posix()
    rel_val = val_dir.relative_to(resolved_dataset_dir).as_posix()
    rel_test: str | None = None
    if test_subdir is not None and test_subdir.strip():
        test_dir = resolve_safe_path(resolved_dataset_dir, test_subdir, field_name="test_subdir")
        if test_dir.is_dir():
            rel_test = test_dir.relative_to(resolved_dataset_dir).as_posix()

    lines = [
        f"path: {json.dumps(str(resolved_dataset_dir))}",
        f"train: {json.dumps(rel_train)}",
        f"val: {json.dumps(rel_val)}",
    ]
    if rel_test is not None:
        lines.append(f"test: {json.dumps(rel_test)}")
    lines.extend(
        [
            f"nc: {len(EXPECTED_PLATE_NAMES)}",
            "names:",
            f"  {PLATE_CLASS_ID}: {PLATE_CLASS_NAME}",
        ]
    )

    written_path = write_text_atomic(output_yaml_path, "\n".join(lines) + "\n")
    validate_yolo_dataset_yaml(
        written_path,
        expected_names=EXPECTED_PLATE_NAMES,
        check_dirs_exist=True,
    )
    return written_path


def _coerce_finite_float(value: object) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        numeric = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    return numeric if math.isfinite(numeric) else None


def extract_detection_metrics(train_results: Any) -> dict[str, float]:
    """Extract precision, recall, map50, and map50_95 from Ultralytics training results."""
    if train_results is None:
        return {}

    metrics: dict[str, float] = {}
    results_dict = (
        train_results
        if isinstance(train_results, Mapping)
        else getattr(train_results, "results_dict", None)
    )
    if isinstance(results_dict, Mapping):
        for canonical_key, aliases in _METRIC_KEY_ALIASES.items():
            for alias in aliases:
                if alias in results_dict:
                    numeric = _coerce_finite_float(results_dict[alias])
                    if numeric is not None:
                        metrics[canonical_key] = numeric
                        break

    box_metrics = getattr(train_results, "box", None)
    if box_metrics is not None:
        box_attrs = {
            "precision": "mp",
            "recall": "mr",
            "map50": "map50",
            "map50_95": "map",
        }
        for canonical_key, attr_name in box_attrs.items():
            if canonical_key not in metrics and hasattr(box_metrics, attr_name):
                numeric = _coerce_finite_float(getattr(box_metrics, attr_name))
                if numeric is not None:
                    metrics[canonical_key] = numeric

    return metrics


def _validate_training_hyperparameters(config: PlateTrainingConfig) -> str:
    validated_run_name = validate_run_name(config.run_name)
    positive_int_fields = (
        ("epochs", config.epochs),
        ("imgsz", config.imgsz),
        ("batch", config.batch),
    )
    for field_name, value in positive_int_fields:
        if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
            raise TrainingConfigError(f"{field_name} must be a strictly positive integer.")

    non_negative_int_fields = (
        ("patience", config.patience),
        ("workers", config.workers),
        ("seed", config.seed),
    )
    for field_name, value in non_negative_int_fields:
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            raise TrainingConfigError(f"{field_name} must be a non-negative integer.")

    return validated_run_name


def _locate_best_weights(
    model: Any,
    train_results: Any,
    project_dir: Path,
    run_name: str,
) -> Path:
    candidates: list[Path] = []
    trainer = getattr(model, "trainer", None)
    trainer_best = getattr(trainer, "best", None)
    if trainer_best is not None:
        candidates.append(Path(str(trainer_best)).expanduser().resolve())

    save_dir = getattr(train_results, "save_dir", None)
    if save_dir is not None:
        candidates.append(
            (Path(str(save_dir)).expanduser().resolve() / "weights" / "best.pt").resolve()
        )

    candidates.append((project_dir / run_name / "weights" / "best.pt").resolve())

    for candidate in candidates:
        if candidate.is_file():
            return candidate

    raise TrainingConfigError(
        f"Trained best.pt weights not found in expected locations: {[str(c) for c in candidates]}."
    )


def train_plate_detector(
    config: PlateTrainingConfig,
    *,
    yolo_factory: Callable[[str], Any] | None = None,
) -> PlateTrainingResult:
    """Fine-tune a YOLO11 license plate detector and export best.pt to ONNX."""
    validated_run_name = _validate_training_hyperparameters(config)
    dataset_config = validate_yolo_dataset_yaml(
        config.data_yaml,
        expected_names=EXPECTED_PLATE_NAMES,
        check_dirs_exist=True,
    )
    resolved_output_dir = validate_output_dir(config.output_dir, create=True)
    target_onnx_path = resolve_safe_path(
        resolved_output_dir,
        config.output_filename,
        field_name="output_filename",
    )
    target_metrics_path: Path | None = None
    if config.metrics_filename is not None:
        target_metrics_path = resolve_safe_path(
            resolved_output_dir,
            config.metrics_filename,
            field_name="metrics_filename",
        )

    resolved_project_dir = validate_output_dir(config.project_dir, create=True)
    resolved_base_model = resolve_weights_argument(config.base_model)
    factory = yolo_factory if yolo_factory is not None else import_ultralytics_yolo()
    model = factory(resolved_base_model)

    train_kwargs: dict[str, object] = {
        "data": str(dataset_config.yaml_path),
        "epochs": config.epochs,
        "imgsz": config.imgsz,
        "batch": config.batch,
        "project": str(resolved_project_dir),
        "name": validated_run_name,
        "patience": config.patience,
        "workers": config.workers,
        "seed": config.seed,
        "exist_ok": True,
    }
    if config.device is not None and config.device.strip():
        train_kwargs["device"] = config.device.strip()

    train_results = model.train(**train_kwargs)
    best_weights_path = _locate_best_weights(
        model,
        train_results,
        resolved_project_dir,
        validated_run_name,
    )

    export_result = export_ultralytics_model_to_onnx(
        best_weights_path,
        target_onnx_path,
        imgsz=config.imgsz,
        opset=config.opset,
        simplify=config.simplify,
        dynamic=False,
        half=False,
        nms=False,
        verify_onnx=config.verify_onnx,
        yolo_factory=yolo_factory,
    )

    metrics = extract_detection_metrics(train_results)
    result = PlateTrainingResult(
        dataset_yaml=dataset_config.yaml_path,
        base_model=resolved_base_model,
        best_weights_path=best_weights_path,
        export_result=export_result,
        metrics=metrics,
        metrics_path=target_metrics_path,
        run_name=validated_run_name,
        epochs=config.epochs,
        trained_at=datetime.now(timezone.utc).isoformat(),
    )

    if target_metrics_path is not None:
        write_json_atomic(target_metrics_path, result.to_dict())

    return result


def build_arg_parser() -> argparse.ArgumentParser:
    """Build the CLI argument parser for license plate detector training."""
    parser = argparse.ArgumentParser(
        description="Fine-tune a YOLO11 license plate detector and export to ONNX.",
    )
    parser.add_argument(
        "--data-yaml",
        default=None,
        help="Path to YOLO dataset YAML file (or output YAML path with --dataset-dir).",
    )
    parser.add_argument(
        "--dataset-dir",
        default=None,
        help="Dataset root directory from which to generate a validated plate YAML.",
    )
    parser.add_argument(
        "--generate-yaml-only",
        action="store_true",
        help="Generate and validate the dataset YAML from --dataset-dir without training.",
    )
    parser.add_argument(
        "--base-model",
        default=DEFAULT_PLATE_BASE_MODEL,
        help=f"Base YOLO weights alias or local .pt file (default: {DEFAULT_PLATE_BASE_MODEL}).",
    )
    parser.add_argument(
        "--output-dir",
        default=str(DEFAULT_MODELS_DIR),
        help="Target directory for plate_detector.onnx and metrics JSON.",
    )
    parser.add_argument(
        "--output-filename",
        default=DEFAULT_PLATE_OUTPUT_FILENAME,
        help="Output ONNX filename inside --output-dir.",
    )
    parser.add_argument(
        "--metrics-filename",
        default=DEFAULT_PLATE_METRICS_FILENAME,
        help="Training metrics JSON filename inside --output-dir.",
    )
    parser.add_argument(
        "--no-metrics",
        action="store_true",
        help="Skip writing the training metrics JSON sidecar file.",
    )
    parser.add_argument(
        "--project-dir",
        default=str(DEFAULT_PLATE_PROJECT_DIR),
        help="Directory where Ultralytics training runs are stored.",
    )
    parser.add_argument(
        "--run-name",
        default=DEFAULT_PLATE_RUN_NAME,
        help="Safe run identifier matching ^[A-Za-z0-9_-]{1,64}$.",
    )
    parser.add_argument(
        "--epochs",
        type=int,
        default=DEFAULT_PLATE_EPOCHS,
        help=f"Number of training epochs (default: {DEFAULT_PLATE_EPOCHS}).",
    )
    parser.add_argument(
        "--imgsz",
        type=int,
        default=YOLO_INPUT_SIZE,
        help=f"Square input image size (default: {YOLO_INPUT_SIZE}).",
    )
    parser.add_argument(
        "--batch",
        type=int,
        default=DEFAULT_PLATE_BATCH,
        help=f"Training batch size (default: {DEFAULT_PLATE_BATCH}).",
    )
    parser.add_argument(
        "--device",
        default=None,
        help="Training device (e.g. 'cpu', '0', 'mps').",
    )
    parser.add_argument(
        "--patience",
        type=int,
        default=DEFAULT_PLATE_PATIENCE,
        help=f"Early stopping patience in epochs (default: {DEFAULT_PLATE_PATIENCE}).",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=DEFAULT_PLATE_WORKERS,
        help=f"Dataloader worker count (default: {DEFAULT_PLATE_WORKERS}).",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=DEFAULT_PLATE_SEED,
        help=f"Random seed for reproducibility (default: {DEFAULT_PLATE_SEED}).",
    )
    parser.add_argument(
        "--opset",
        type=int,
        default=DEFAULT_ONNX_OPSET,
        help=f"ONNX opset version (default: {DEFAULT_ONNX_OPSET}).",
    )
    parser.add_argument(
        "--no-simplify",
        action="store_true",
        help="Disable ONNX graph simplification during export.",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point for license plate detector YAML generation and training."""
    parser = build_arg_parser()
    args = parser.parse_args(argv)
    try:
        data_yaml_path: Path
        if args.dataset_dir is not None:
            resolved_dataset = validate_existing_dir(args.dataset_dir, field_name="dataset_dir")
            target_yaml = (
                Path(args.data_yaml)
                if args.data_yaml is not None
                else resolved_dataset / "plate_dataset.yaml"
            )
            data_yaml_path = generate_plate_dataset_yaml(resolved_dataset, target_yaml)
            if args.generate_yaml_only:
                print(json.dumps({"yaml_path": str(data_yaml_path)}, indent=2, ensure_ascii=False))
                return 0
        elif args.generate_yaml_only:
            raise TrainingConfigError("--generate-yaml-only requires --dataset-dir.")
        elif args.data_yaml is None:
            raise TrainingConfigError("Provide --data-yaml or --dataset-dir.")
        else:
            data_yaml_path = Path(args.data_yaml)

        config = PlateTrainingConfig(
            data_yaml=data_yaml_path,
            base_model=args.base_model,
            output_dir=Path(args.output_dir),
            output_filename=args.output_filename,
            metrics_filename=None if args.no_metrics else args.metrics_filename,
            project_dir=Path(args.project_dir),
            run_name=args.run_name,
            epochs=args.epochs,
            imgsz=args.imgsz,
            batch=args.batch,
            device=args.device,
            patience=args.patience,
            workers=args.workers,
            seed=args.seed,
            opset=args.opset,
            simplify=not args.no_simplify,
        )
        result = train_plate_detector(config)
    except (TrainingSecurityError, TrainingConfigError, MissingTrainingDependencyError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(json.dumps(result.to_dict(), indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
