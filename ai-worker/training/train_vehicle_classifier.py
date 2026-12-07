"""Train and export the YOLO11 ONNX vehicle make/model classifier."""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections.abc import Callable, Mapping, Sequence
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.vehicle_classifier import DEFAULT_INPUT_SIZE, load_classifier_labels
from training.common import (
    ALLOWED_IMAGE_EXTENSIONS,
    DEFAULT_MODELS_DIR,
    DEFAULT_ONNX_OPSET,
    MissingTrainingDependencyError,
    TrainingConfigError,
    TrainingSecurityError,
    export_ultralytics_model_to_onnx,
    format_canonical_make_model,
    import_ultralytics_yolo,
    parse_make_model_folder_name,
    resolve_safe_path,
    resolve_weights_argument,
    validate_existing_dir,
    validate_output_dir,
    validate_run_name,
    write_json_atomic,
)

DEFAULT_CLASSIFIER_BASE_MODEL = "yolo11n-cls.pt"
DEFAULT_CLASSIFIER_OUTPUT_FILENAME = "vehicle_classifier.onnx"
DEFAULT_CLASSIFIER_LABELS_FILENAME = "vehicle_classifier_labels.json"
DEFAULT_CLASSIFIER_METRICS_FILENAME = "vehicle_classifier_metrics.json"


@dataclass(frozen=True)
class ClassifierDatasetSummary:
    """Validated summary of a classification dataset with train/ and val/ splits."""

    dataset_dir: Path
    train_dir: Path
    val_dir: Path
    folder_to_index: dict[str, int]
    index_to_folder: dict[int, str]
    index_to_label: dict[int, str]
    train_counts: dict[str, int]
    val_counts: dict[str, int]


@dataclass(frozen=True)
class ClassifierTrainingConfig:
    """Configuration for YOLO11 vehicle make/model classifier training and ONNX export."""

    dataset_dir: Path
    base_model: str | Path = DEFAULT_CLASSIFIER_BASE_MODEL
    project_dir: Path = Path("runs/vehicle_classifier")
    run_name: str = "train"
    output_dir: Path = DEFAULT_MODELS_DIR
    output_filename: str = DEFAULT_CLASSIFIER_OUTPUT_FILENAME
    labels_filename: str = DEFAULT_CLASSIFIER_LABELS_FILENAME
    metrics_filename: str | None = DEFAULT_CLASSIFIER_METRICS_FILENAME
    epochs: int = 40
    imgsz: int = DEFAULT_INPUT_SIZE
    batch: int = 32
    device: str = "cpu"
    patience: int = 10
    workers: int = 4
    seed: int = 42
    opset: int = DEFAULT_ONNX_OPSET
    simplify: bool = True


@dataclass(frozen=True)
class ClassifierTrainingResult:
    """Artifacts and metrics produced by classifier training and ONNX export."""

    dataset_dir: str
    best_weights_path: str
    output_onnx_path: str
    labels_json_path: str
    metrics_json_path: str | None
    num_classes: int
    labels: dict[str, str]
    metrics: dict[str, float]
    onnx_size_bytes: int
    onnx_sha256: str

    def to_dict(self) -> dict[str, Any]:
        """Serialize the training result to a JSON-compatible dictionary."""
        return asdict(self)


def _list_class_folders(split_dir: Path) -> list[str]:
    folders: list[str] = []
    for entry in split_dir.iterdir():
        if entry.name.startswith("."):
            continue
        if not entry.is_dir():
            continue
        resolve_safe_path(split_dir, entry.name)
        folders.append(entry.name)
    return sorted(folders)


def _count_valid_images(class_dir: Path) -> int:
    count = 0
    for entry in class_dir.iterdir():
        if entry.name.startswith("."):
            continue
        resolved = resolve_safe_path(class_dir, entry.name)
        if resolved.is_file() and resolved.suffix.lower() in ALLOWED_IMAGE_EXTENSIONS:
            count += 1
    return count


def scan_classification_dataset(
    dataset_dir: Path | str,
    *,
    min_classes: int = 2,
) -> ClassifierDatasetSummary:
    """Validate and summarize an ImageFolder classification dataset (train/ and val/)."""
    if min_classes < 1:
        raise TrainingConfigError("min_classes must be at least 1.")

    dataset_root = validate_existing_dir(dataset_dir)
    train_dir = resolve_safe_path(dataset_root, "train")
    val_dir = resolve_safe_path(dataset_root, "val")
    if not train_dir.is_dir() or not val_dir.is_dir():
        raise TrainingConfigError(
            f"Classification dataset must contain 'train/' and 'val/' directories: {dataset_root}"
        )

    train_folders = _list_class_folders(train_dir)
    val_folders = _list_class_folders(val_dir)
    if len(train_folders) < min_classes:
        raise TrainingConfigError(
            f"Expected at least {min_classes} classes in train/, found {len(train_folders)}."
        )
    if set(train_folders) != set(val_folders):
        missing_in_val = sorted(set(train_folders) - set(val_folders))
        missing_in_train = sorted(set(val_folders) - set(train_folders))
        raise TrainingConfigError(
            "Class folders in train/ and val/ do not match "
            f"(missing in val: {missing_in_val}, missing in train: {missing_in_train})."
        )

    folder_to_index: dict[str, int] = {}
    index_to_folder: dict[int, str] = {}
    index_to_label: dict[int, str] = {}
    train_counts: dict[str, int] = {}
    val_counts: dict[str, int] = {}
    seen_canonical: dict[str, str] = {}

    for idx, folder_name in enumerate(train_folders):
        train_class_dir = resolve_safe_path(train_dir, folder_name)
        val_class_dir = resolve_safe_path(val_dir, folder_name)
        train_count = _count_valid_images(train_class_dir)
        val_count = _count_valid_images(val_class_dir)
        if train_count < 1:
            raise TrainingConfigError(
                f"Class '{folder_name}' has no valid images in train/."
            )
        if val_count < 1:
            raise TrainingConfigError(
                f"Class '{folder_name}' has no valid images in val/."
            )

        marque, modele = parse_make_model_folder_name(folder_name)
        canonical_label = format_canonical_make_model(marque, modele)
        canonical_key = canonical_label.casefold()
        if canonical_key in seen_canonical:
            raise TrainingConfigError(
                f"Duplicate canonical label '{canonical_label}' for folders "
                f"'{seen_canonical[canonical_key]}' and '{folder_name}'."
            )
        seen_canonical[canonical_key] = folder_name

        folder_to_index[folder_name] = idx
        index_to_folder[idx] = folder_name
        index_to_label[idx] = canonical_label
        train_counts[folder_name] = train_count
        val_counts[folder_name] = val_count

    return ClassifierDatasetSummary(
        dataset_dir=dataset_root,
        train_dir=train_dir,
        val_dir=val_dir,
        folder_to_index=folder_to_index,
        index_to_folder=index_to_folder,
        index_to_label=index_to_label,
        train_counts=train_counts,
        val_counts=val_counts,
    )


def build_classifier_labels_dict(summary: ClassifierDatasetSummary) -> dict[str, str]:
    """Build an ordered JSON-ready mapping {'0': 'Marque|Modele', ...}."""
    return {
        str(idx): summary.index_to_label[idx]
        for idx in sorted(summary.index_to_label)
    }


def _normalize_model_names(
    model_names: Mapping[int, str] | Mapping[str, str] | Sequence[str],
) -> dict[int, str]:
    if isinstance(model_names, Mapping):
        normalized: dict[int, str] = {}
        for raw_key, raw_name in model_names.items():
            if isinstance(raw_key, bool):
                raise TrainingConfigError(f"Invalid boolean class index: {raw_key!r}")
            try:
                idx = int(raw_key)
            except (TypeError, ValueError) as exc:
                raise TrainingConfigError(
                    f"Invalid class index in model names: {raw_key!r}"
                ) from exc
            if idx < 0 or not isinstance(raw_name, str) or not raw_name.strip():
                raise TrainingConfigError(
                    f"Invalid model class entry: {raw_key!r} -> {raw_name!r}"
                )
            normalized[idx] = raw_name.strip()
        return normalized

    if isinstance(model_names, Sequence) and not isinstance(model_names, (str, bytes)):
        normalized = {}
        for idx, raw_name in enumerate(model_names):
            if not isinstance(raw_name, str) or not raw_name.strip():
                raise TrainingConfigError(
                    f"Invalid model class name at index {idx}: {raw_name!r}"
                )
            normalized[idx] = raw_name.strip()
        return normalized

    raise TrainingConfigError(
        f"Unsupported model_names container type: {type(model_names).__name__}"
    )


def verify_model_labels_alignment(
    model_names: Mapping[int, str] | Mapping[str, str] | Sequence[str],
    expected_summary: ClassifierDatasetSummary,
) -> dict[str, str]:
    """Verify exact index-by-index alignment between model class names and dataset summary."""
    actual = _normalize_model_names(model_names)
    expected_indices = sorted(expected_summary.index_to_folder)

    if len(actual) != len(expected_indices) or set(actual) != set(expected_indices):
        raise TrainingConfigError(
            "Model class indices do not match dataset summary: "
            f"expected {expected_indices}, got {sorted(actual)}."
        )

    for idx in expected_indices:
        actual_name = actual[idx]
        expected_folder = expected_summary.index_to_folder[idx]
        expected_label = expected_summary.index_to_label[idx]
        if actual_name not in (expected_folder, expected_label):
            raise TrainingConfigError(
                f"Class index {idx} mismatch: model has '{actual_name}', "
                f"expected '{expected_folder}' or '{expected_label}'."
            )

    return build_classifier_labels_dict(expected_summary)


def write_and_verify_classifier_labels(
    labels_path: Path | str,
    labels_mapping: Mapping[str, str],
) -> Path:
    """Atomically write classifier labels JSON and verify round-trip with app loader."""
    if not labels_mapping:
        raise TrainingConfigError("labels_mapping must not be empty.")

    indexed_entries: list[tuple[int, str]] = []
    for raw_key, label in labels_mapping.items():
        if isinstance(raw_key, bool):
            raise TrainingConfigError(f"Invalid boolean label key: {raw_key!r}")
        try:
            idx = int(raw_key)
        except (TypeError, ValueError) as exc:
            raise TrainingConfigError(f"Invalid label key: {raw_key!r}") from exc
        if idx < 0 or not isinstance(label, str) or "|" not in label:
            raise TrainingConfigError(
                f"Invalid label entry {raw_key!r}: {label!r}. Expected 'Marque|Modele'."
            )
        indexed_entries.append((idx, label.strip()))

    ordered_mapping = {
        str(idx): label for idx, label in sorted(indexed_entries, key=lambda item: item[0])
    }
    target_path = Path(labels_path).resolve()
    validate_output_dir(target_path.parent)
    write_json_atomic(target_path, ordered_mapping)

    reloaded = load_classifier_labels(target_path)
    if len(reloaded) != len(ordered_mapping):
        raise TrainingConfigError(
            f"Classifier labels round-trip count mismatch: wrote {len(ordered_mapping)}, "
            f"loaded {len(reloaded)} from {target_path}."
        )
    for key_str, expected_label in ordered_mapping.items():
        idx = int(key_str)
        if idx not in reloaded:
            raise TrainingConfigError(
                f"Classifier labels round-trip missing index {idx} in {target_path}."
            )
        reloaded_label = f"{reloaded[idx][0]}|{reloaded[idx][1]}"
        if reloaded_label != expected_label:
            raise TrainingConfigError(
                f"Classifier labels round-trip mismatch at index {idx}: "
                f"expected '{expected_label}', loaded '{reloaded_label}'."
            )

    return target_path


def _extract_finite_float(mapping: Mapping[str, Any], keys: Sequence[str]) -> float | None:
    for key in keys:
        if key not in mapping:
            continue
        value = mapping[key]
        if isinstance(value, bool):
            continue
        try:
            numeric = float(value)
        except (TypeError, ValueError):
            continue
        if math.isfinite(numeric):
            return round(numeric, 6)
    return None


def extract_classification_metrics(train_results: Any) -> dict[str, float]:
    """Extract top-1 and top-5 classification accuracy from Ultralytics training results."""
    metrics: dict[str, float] = {}
    if train_results is None:
        return metrics

    source_dict: dict[str, Any] = {}
    if isinstance(train_results, Mapping):
        source_dict.update(train_results)
    else:
        results_dict = getattr(train_results, "results_dict", None)
        if isinstance(results_dict, Mapping):
            source_dict.update(results_dict)
        for attr_name in ("top1", "top5", "top1_accuracy", "top5_accuracy"):
            attr_val = getattr(train_results, attr_name, None)
            if attr_val is not None:
                source_dict.setdefault(attr_name, attr_val)

    top1 = _extract_finite_float(
        source_dict,
        ("metrics/accuracy_top1", "top1_accuracy", "top1"),
    )
    if top1 is not None:
        metrics["top1_accuracy"] = top1

    top5 = _extract_finite_float(
        source_dict,
        ("metrics/accuracy_top5", "top5_accuracy", "top5"),
    )
    if top5 is not None:
        metrics["top5_accuracy"] = top5

    return metrics


def _validate_training_config(config: ClassifierTrainingConfig) -> None:
    if config.epochs < 1:
        raise TrainingConfigError("epochs must be >= 1.")
    if config.imgsz < 32:
        raise TrainingConfigError("imgsz must be >= 32.")
    if config.batch < 1:
        raise TrainingConfigError("batch must be >= 1.")
    if config.patience < 0:
        raise TrainingConfigError("patience must be >= 0.")
    if config.workers < 0:
        raise TrainingConfigError("workers must be >= 0.")
    if config.opset < 11:
        raise TrainingConfigError("opset must be >= 11.")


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
        candidates.append(Path(trainer_best))

    save_dir = getattr(train_results, "save_dir", None)
    if save_dir is not None:
        candidates.append(Path(save_dir) / "weights" / "best.pt")

    candidates.append(project_dir / run_name / "weights" / "best.pt")

    for candidate in candidates:
        resolved = candidate.resolve()
        if resolved.is_file():
            return resolved

    raise TrainingConfigError(
        f"Could not locate trained best.pt weights for run '{run_name}' in {project_dir}."
    )


def train_vehicle_classifier(
    config: ClassifierTrainingConfig,
    *,
    yolo_factory: Callable[[str], Any] | None = None,
) -> ClassifierTrainingResult:
    """Validate dataset, train YOLO11 classifier, verify labels, and export ONNX."""
    _validate_training_config(config)
    run_name = validate_run_name(config.run_name)
    project_dir = validate_output_dir(config.project_dir)
    output_dir = validate_output_dir(config.output_dir)

    output_onnx_path = resolve_safe_path(output_dir, config.output_filename)
    labels_json_path = resolve_safe_path(output_dir, config.labels_filename)
    metrics_json_path = (
        resolve_safe_path(output_dir, config.metrics_filename)
        if config.metrics_filename is not None
        else None
    )

    summary = scan_classification_dataset(config.dataset_dir)
    weights_arg = resolve_weights_argument(config.base_model)
    factory = yolo_factory if yolo_factory is not None else import_ultralytics_yolo()

    model = factory(weights_arg)
    train_results = model.train(
        data=str(summary.dataset_dir),
        epochs=config.epochs,
        imgsz=config.imgsz,
        batch=config.batch,
        device=config.device,
        patience=config.patience,
        workers=config.workers,
        seed=config.seed,
        project=str(project_dir),
        name=run_name,
        exist_ok=True,
    )

    best_weights_path = _locate_best_weights(model, train_results, project_dir, run_name)
    best_model = factory(str(best_weights_path))
    model_names = (
        getattr(best_model, "names", None)
        or getattr(model, "names", None)
        or getattr(train_results, "names", None)
    )
    if model_names is None:
        raise TrainingConfigError(
            "Trained classifier model does not expose a 'names' mapping."
        )

    verified_labels = verify_model_labels_alignment(model_names, summary)
    export_result = export_ultralytics_model_to_onnx(
        best_weights_path,
        output_onnx_path,
        imgsz=config.imgsz,
        opset=config.opset,
        simplify=config.simplify,
        nms=False,
        yolo_factory=factory,
    )

    verified_labels_path = write_and_verify_classifier_labels(
        labels_json_path,
        verified_labels,
    )
    metrics = extract_classification_metrics(train_results)
    result = ClassifierTrainingResult(
        dataset_dir=str(summary.dataset_dir),
        best_weights_path=str(best_weights_path),
        output_onnx_path=str(export_result.output_path),
        labels_json_path=str(verified_labels_path),
        metrics_json_path=str(metrics_json_path) if metrics_json_path is not None else None,
        num_classes=len(verified_labels),
        labels=verified_labels,
        metrics=metrics,
        onnx_size_bytes=export_result.file_size_bytes,
        onnx_sha256=export_result.sha256,
    )

    if metrics_json_path is not None:
        write_json_atomic(metrics_json_path, result.to_dict())

    return result


def build_arg_parser() -> argparse.ArgumentParser:
    """Build the CLI argument parser for vehicle classifier training."""
    parser = argparse.ArgumentParser(
        description="Train and export a YOLO11 vehicle make/model classifier to ONNX."
    )
    parser.add_argument(
        "--dataset-dir",
        type=Path,
        required=True,
        help="Path to classification dataset directory containing train/ and val/.",
    )
    parser.add_argument(
        "--base-model",
        default=DEFAULT_CLASSIFIER_BASE_MODEL,
        help=f"Base YOLO11 classification weights (default: {DEFAULT_CLASSIFIER_BASE_MODEL}).",
    )
    parser.add_argument(
        "--project-dir",
        type=Path,
        default=Path("runs/vehicle_classifier"),
        help="Directory for Ultralytics training runs.",
    )
    parser.add_argument(
        "--run-name",
        default="train",
        help="Run subdirectory name (alphanumeric, '_', '-').",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_MODELS_DIR,
        help="Destination directory for exported ONNX and labels JSON.",
    )
    parser.add_argument(
        "--output-filename",
        default=DEFAULT_CLASSIFIER_OUTPUT_FILENAME,
        help=f"Exported ONNX filename (default: {DEFAULT_CLASSIFIER_OUTPUT_FILENAME}).",
    )
    parser.add_argument(
        "--labels-filename",
        default=DEFAULT_CLASSIFIER_LABELS_FILENAME,
        help=f"Labels JSON filename (default: {DEFAULT_CLASSIFIER_LABELS_FILENAME}).",
    )
    parser.add_argument(
        "--metrics-filename",
        default=DEFAULT_CLASSIFIER_METRICS_FILENAME,
        help=f"Metrics JSON filename (default: {DEFAULT_CLASSIFIER_METRICS_FILENAME}).",
    )
    parser.add_argument(
        "--no-metrics-file",
        action="store_true",
        help="Disable writing the metrics JSON file.",
    )
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--imgsz", type=int, default=DEFAULT_INPUT_SIZE)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--patience", type=int, default=10)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--opset", type=int, default=DEFAULT_ONNX_OPSET)
    parser.add_argument(
        "--no-simplify",
        action="store_true",
        help="Disable ONNX graph simplification during export.",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for training and exporting the vehicle classifier."""
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    config = ClassifierTrainingConfig(
        dataset_dir=args.dataset_dir,
        base_model=args.base_model,
        project_dir=args.project_dir,
        run_name=args.run_name,
        output_dir=args.output_dir,
        output_filename=args.output_filename,
        labels_filename=args.labels_filename,
        metrics_filename=None if args.no_metrics_file else args.metrics_filename,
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

    try:
        result = train_vehicle_classifier(config)
    except (
        TrainingSecurityError,
        TrainingConfigError,
        MissingTrainingDependencyError,
    ) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    print(json.dumps(result.to_dict(), indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
