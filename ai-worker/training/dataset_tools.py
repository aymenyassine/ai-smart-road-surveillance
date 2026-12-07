"""Dataset preparation, auditing, and manifest utilities (stdlib + Pillow only)."""

from __future__ import annotations

import argparse
import json
import math
import random
import re
import sys
from collections.abc import Sequence
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from PIL import Image, UnidentifiedImageError

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.detector import PLATE_CLASS_ID
from training.common import (
    ALLOWED_IMAGE_EXTENSIONS,
    TrainingConfigError,
    TrainingSecurityError,
    copy_file_atomic,
    format_canonical_make_model,
    parse_make_model_folder_name,
    resolve_safe_path,
    validate_existing_dir,
    validate_output_dir,
    write_json_atomic,
)

_RATIO_SUM_TOLERANCE = 1e-6
_SAFE_SPLIT_NAME_RE = re.compile(r"^[A-Za-z0-9_-]{1,32}$")
_VALID_DATASET_TYPES = frozenset({"classification", "plate"})


@dataclass(frozen=True)
class ClassificationSplitReport:
    """Summary of a deterministic stratified train/val/test classification split."""

    source_dir: str
    output_dir: str
    seed: int
    ratios: dict[str, float]
    total_images: int
    classes: dict[str, dict[str, int]]

    def to_dict(self) -> dict[str, Any]:
        """Serialize the split report to a JSON-compatible dictionary."""
        return asdict(self)


@dataclass(frozen=True)
class PlateDatasetAuditReport:
    """Integrity audit report for a YOLO license plate detection dataset."""

    dataset_dir: str
    valid: bool
    split_image_counts: dict[str, int]
    split_label_counts: dict[str, int]
    total_boxes: int
    missing_label_files: list[str]
    orphan_label_files: list[str]
    corrupt_images: list[str]
    invalid_label_lines: list[str]

    def to_dict(self) -> dict[str, Any]:
        """Serialize the audit report to a JSON-compatible dictionary."""
        return asdict(self)


@dataclass(frozen=True)
class SampleDatasetManifest:
    """Dataset inventory manifest written atomically as JSON."""

    dataset_type: str
    dataset_dir: str
    generated_at: str
    summary: dict[str, object]

    def to_dict(self) -> dict[str, Any]:
        """Serialize the manifest to a JSON-compatible dictionary."""
        return asdict(self)


def _verify_image_file(image_path: Path) -> None:
    with Image.open(image_path) as img:
        img.verify()


def _validate_split_ratios(
    train_ratio: float,
    val_ratio: float,
    test_ratio: float,
) -> dict[str, float]:
    values = (train_ratio, val_ratio, test_ratio)
    if not all(isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val) for val in values):
        raise TrainingConfigError("Split ratios must be finite numbers.")
    if train_ratio <= 0.0 or val_ratio <= 0.0 or test_ratio < 0.0:
        raise TrainingConfigError(
            "Split ratios must satisfy train_ratio > 0, val_ratio > 0, and test_ratio >= 0."
        )
    total = float(train_ratio) + float(val_ratio) + float(test_ratio)
    if abs(total - 1.0) > _RATIO_SUM_TOLERANCE:
        raise TrainingConfigError(
            f"Split ratios must sum to 1.0 (got {total:.6f})."
        )
    return {
        "train": round(float(train_ratio), 6),
        "val": round(float(val_ratio), 6),
        "test": round(float(test_ratio), 6),
    }


def _compute_split_counts(
    total: int,
    train_ratio: float,
    val_ratio: float,
    test_ratio: float,
) -> tuple[int, int, int]:
    if total < 2:
        raise TrainingConfigError("Each class must contain at least 2 images to split.")

    if test_ratio == 0.0:
        val_count = max(1, min(total - 1, int(round(total * val_ratio))))
        train_count = total - val_count
        return train_count, val_count, 0

    val_count = max(1, int(round(total * val_ratio)))
    test_count = int(round(total * test_ratio)) if total >= 3 else 0
    train_count = total - val_count - test_count

    while train_count < 1 and test_count > 0:
        test_count -= 1
        train_count += 1
    while train_count < 1 and val_count > 1:
        val_count -= 1
        train_count += 1

    return train_count, val_count, test_count


def _collect_confined_images(directory: Path) -> list[Path]:
    images: list[Path] = []
    for entry in sorted(directory.iterdir(), key=lambda item: item.name):
        if entry.name.startswith("."):
            continue
        resolved = resolve_safe_path(directory, entry.name)
        if resolved.is_file() and resolved.suffix.lower() in ALLOWED_IMAGE_EXTENSIONS:
            images.append(resolved)
    return images


def split_classification_dataset(
    source_dir: Path | str,
    output_dir: Path | str,
    *,
    train_ratio: float = 0.70,
    val_ratio: float = 0.20,
    test_ratio: float = 0.10,
    seed: int = 42,
    verify_images: bool = True,
    dry_run: bool = False,
) -> ClassificationSplitReport:
    """Deterministically split a class-per-folder image dataset into train/val/test."""
    ratios = _validate_split_ratios(train_ratio, val_ratio, test_ratio)
    src_root = validate_existing_dir(source_dir)
    dst_root = Path(output_dir).resolve()

    if dst_root == src_root or dst_root.is_relative_to(src_root):
        raise TrainingSecurityError(
            f"output_dir ({dst_root}) must not be equal to or inside source_dir ({src_root})."
        )

    class_folders = sorted(
        entry.name
        for entry in src_root.iterdir()
        if not entry.name.startswith(".") and entry.is_dir()
    )
    if not class_folders:
        raise TrainingConfigError(
            f"No class subdirectories found in source_dir: {src_root}"
        )

    rng = random.Random(seed)
    planned_copies: list[tuple[Path, Path]] = []
    class_counts: dict[str, dict[str, int]] = {}
    total_images = 0

    for folder_name in class_folders:
        class_dir = resolve_safe_path(src_root, folder_name)
        images = _collect_confined_images(class_dir)
        if len(images) < 2:
            raise TrainingConfigError(
                f"Class '{folder_name}' has {len(images)} valid images; at least 2 are required."
            )

        if verify_images:
            for image_path in images:
                try:
                    _verify_image_file(image_path)
                except (
                    OSError,
                    UnidentifiedImageError,
                    ValueError,
                    Image.DecompressionBombError,
                ) as exc:
                    raise TrainingConfigError(
                        f"Corrupt image in class '{folder_name}': {image_path.name} ({exc})"
                    ) from exc

        shuffled = list(images)
        rng.shuffle(shuffled)
        train_n, val_n, test_n = _compute_split_counts(
            len(shuffled), train_ratio, val_ratio, test_ratio
        )

        split_slices = {
            "train": shuffled[:train_n],
            "val": shuffled[train_n : train_n + val_n],
            "test": shuffled[train_n + val_n : train_n + val_n + test_n],
        }
        class_counts[folder_name] = {
            "train": train_n,
            "val": val_n,
            "test": test_n,
        }
        total_images += len(shuffled)

        if not dry_run:
            for split_name, split_files in split_slices.items():
                if not split_files:
                    continue
                split_class_dir = resolve_safe_path(dst_root, f"{split_name}/{folder_name}")
                for src_file in split_files:
                    dst_file = resolve_safe_path(split_class_dir, src_file.name)
                    planned_copies.append((src_file, dst_file))

    if not dry_run:
        validate_output_dir(dst_root)
        for src_file, dst_file in planned_copies:
            dst_file.parent.mkdir(parents=True, exist_ok=True)
            copy_file_atomic(src_file, dst_file)

    return ClassificationSplitReport(
        source_dir=str(src_root),
        output_dir=str(dst_root),
        seed=seed,
        ratios=ratios,
        total_images=total_images,
        classes=class_counts,
    )


def _validate_yolo_label_line(
    line: str,
    expected_class_id: int,
) -> str | None:
    tokens = line.split()
    if len(tokens) != 5:
        return f"expected 5 fields, got {len(tokens)}"

    raw_cls = tokens[0]
    try:
        class_id = int(raw_cls)
    except ValueError:
        return f"invalid integer class_id '{raw_cls}'"
    if str(class_id) != raw_cls.lstrip("+"):
        return f"non-canonical integer class_id '{raw_cls}'"
    if class_id != expected_class_id:
        return f"unexpected class_id {class_id} (expected {expected_class_id})"

    coords: list[float] = []
    for raw_coord in tokens[1:]:
        try:
            value = float(raw_coord)
        except ValueError:
            return f"invalid float coordinate '{raw_coord}'"
        if not math.isfinite(value):
            return f"non-finite coordinate '{raw_coord}'"
        coords.append(value)

    cx, cy, width, height = coords
    if not (0.0 <= cx <= 1.0 and 0.0 <= cy <= 1.0):
        return f"center ({cx}, {cy}) outside [0, 1]"
    if not (0.0 < width <= 1.0 and 0.0 < height <= 1.0):
        return f"size ({width}, {height}) outside (0, 1]"

    return None


def _audit_plate_split(
    root: Path,
    split: str,
    expected_class_id: int,
    verify_images: bool,
) -> tuple[int, int, int, list[str], list[str], list[str], list[str]]:
    if not _SAFE_SPLIT_NAME_RE.match(split):
        raise TrainingSecurityError(f"Unsafe split name: {split!r}")

    img_dir = resolve_safe_path(root, f"images/{split}")
    lbl_dir = resolve_safe_path(root, f"labels/{split}")

    image_map: dict[str, Path] = {}
    if img_dir.is_dir():
        for img_path in _collect_confined_images(img_dir):
            image_map[img_path.stem] = img_path

    label_map: dict[str, Path] = {}
    if lbl_dir.is_dir():
        for entry in sorted(lbl_dir.iterdir(), key=lambda item: item.name):
            if entry.name.startswith("."):
                continue
            resolved = resolve_safe_path(lbl_dir, entry.name)
            if resolved.is_file() and resolved.suffix.lower() == ".txt":
                label_map[resolved.stem] = resolved

    missing_labels = [
        f"labels/{split}/{stem}.txt" for stem in sorted(image_map.keys() - label_map.keys())
    ]
    orphan_labels = [
        f"labels/{split}/{stem}.txt" for stem in sorted(label_map.keys() - image_map.keys())
    ]

    corrupt_images: list[str] = []
    if verify_images:
        for stem in sorted(image_map):
            img_path = image_map[stem]
            try:
                _verify_image_file(img_path)
            except (
                OSError,
                UnidentifiedImageError,
                ValueError,
                Image.DecompressionBombError,
            ):
                corrupt_images.append(f"images/{split}/{img_path.name}")

    total_boxes = 0
    invalid_lines: list[str] = []
    for stem in sorted(label_map):
        lbl_path = label_map[stem]
        try:
            content = lbl_path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as exc:
            invalid_lines.append(f"labels/{split}/{lbl_path.name}:0: unreadable file ({exc})")
            continue

        for line_no, raw_line in enumerate(content.splitlines(), start=1):
            stripped = raw_line.strip()
            if not stripped:
                continue
            error_msg = _validate_yolo_label_line(stripped, expected_class_id)
            if error_msg is not None:
                invalid_lines.append(f"labels/{split}/{lbl_path.name}:{line_no}: {error_msg}")
            else:
                total_boxes += 1

    return (
        len(image_map),
        len(label_map),
        total_boxes,
        missing_labels,
        orphan_labels,
        corrupt_images,
        invalid_lines,
    )


def audit_plate_dataset(
    dataset_dir: Path | str,
    *,
    splits: Sequence[str] = ("train", "val", "test"),
    expected_class_id: int = PLATE_CLASS_ID,
    verify_images: bool = True,
) -> PlateDatasetAuditReport:
    """Audit a YOLO license plate dataset for missing/orphan labels, corrupt images, and invalid boxes."""
    if not splits:
        raise TrainingConfigError("splits must not be empty.")
    if expected_class_id < 0:
        raise TrainingConfigError("expected_class_id must be >= 0.")

    root = validate_existing_dir(dataset_dir)
    split_image_counts: dict[str, int] = {}
    split_label_counts: dict[str, int] = {}
    total_boxes = 0
    missing_label_files: list[str] = []
    orphan_label_files: list[str] = []
    corrupt_images: list[str] = []
    invalid_label_lines: list[str] = []

    for split in splits:
        (
            img_count,
            lbl_count,
            boxes,
            missing,
            orphan,
            corrupt,
            invalid,
        ) = _audit_plate_split(root, split, expected_class_id, verify_images)
        split_image_counts[split] = img_count
        split_label_counts[split] = lbl_count
        total_boxes += boxes
        missing_label_files.extend(missing)
        orphan_label_files.extend(orphan)
        corrupt_images.extend(corrupt)
        invalid_label_lines.extend(invalid)

    is_valid = (
        split_image_counts.get("train", 0) > 0
        and split_image_counts.get("val", 0) > 0
        and not missing_label_files
        and not orphan_label_files
        and not corrupt_images
        and not invalid_label_lines
    )

    return PlateDatasetAuditReport(
        dataset_dir=str(root),
        valid=is_valid,
        split_image_counts=split_image_counts,
        split_label_counts=split_label_counts,
        total_boxes=total_boxes,
        missing_label_files=missing_label_files,
        orphan_label_files=orphan_label_files,
        corrupt_images=corrupt_images,
        invalid_label_lines=invalid_label_lines,
    )


def _summarize_classification_directory(root: Path) -> dict[str, object]:
    split_names = [
        name for name in ("train", "val", "test") if resolve_safe_path(root, name).is_dir()
    ]
    if split_names:
        splits_summary: dict[str, dict[str, int]] = {}
        canonical_labels: dict[str, str] = {}
        total_images = 0
        for split_name in split_names:
            split_dir = resolve_safe_path(root, split_name)
            class_counts: dict[str, int] = {}
            for entry in sorted(split_dir.iterdir(), key=lambda item: item.name):
                if entry.name.startswith(".") or not entry.is_dir():
                    continue
                class_dir = resolve_safe_path(split_dir, entry.name)
                count = len(_collect_confined_images(class_dir))
                class_counts[entry.name] = count
                total_images += count
                if entry.name not in canonical_labels:
                    try:
                        marque, modele = parse_make_model_folder_name(entry.name)
                        canonical_labels[entry.name] = format_canonical_make_model(marque, modele)
                    except TrainingConfigError:
                        canonical_labels[entry.name] = entry.name
            splits_summary[split_name] = class_counts

        return {
            "layout": "split",
            "splits": splits_summary,
            "canonical_labels": canonical_labels,
            "num_classes": len(canonical_labels),
            "total_images": total_images,
        }

    flat_counts: dict[str, int] = {}
    canonical_labels = {}
    total_images = 0
    for entry in sorted(root.iterdir(), key=lambda item: item.name):
        if entry.name.startswith(".") or not entry.is_dir():
            continue
        class_dir = resolve_safe_path(root, entry.name)
        count = len(_collect_confined_images(class_dir))
        flat_counts[entry.name] = count
        total_images += count
        try:
            marque, modele = parse_make_model_folder_name(entry.name)
            canonical_labels[entry.name] = format_canonical_make_model(marque, modele)
        except TrainingConfigError:
            canonical_labels[entry.name] = entry.name

    return {
        "layout": "flat",
        "classes": flat_counts,
        "canonical_labels": canonical_labels,
        "num_classes": len(flat_counts),
        "total_images": total_images,
    }


def generate_sample_dataset_manifest(
    dataset_dir: Path | str,
    output_path: Path | str,
    *,
    dataset_type: str = "classification",
) -> SampleDatasetManifest:
    """Generate and atomically write a JSON inventory manifest for a classification or plate dataset."""
    if dataset_type not in _VALID_DATASET_TYPES:
        raise TrainingConfigError(
            f"Unsupported dataset_type '{dataset_type}'. Expected one of {sorted(_VALID_DATASET_TYPES)}."
        )

    root = validate_existing_dir(dataset_dir)
    if dataset_type == "classification":
        summary: dict[str, object] = _summarize_classification_directory(root)
    else:
        audit_report = audit_plate_dataset(root, verify_images=True)
        summary = dict(audit_report.to_dict())

    manifest = SampleDatasetManifest(
        dataset_type=dataset_type,
        dataset_dir=str(root),
        generated_at=datetime.now(timezone.utc).isoformat(),
        summary=summary,
    )
    target_path = Path(output_path).resolve()
    validate_output_dir(target_path.parent)
    write_json_atomic(target_path, manifest.to_dict())
    return manifest


def build_arg_parser() -> argparse.ArgumentParser:
    """Build the CLI argument parser with split-classifier, audit-plates, and manifest subcommands."""
    parser = argparse.ArgumentParser(
        description="Dataset preparation, auditing, and manifest tools for AI Smart Road Surveillance."
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    split_parser = subparsers.add_parser(
        "split-classifier",
        help="Split a class-per-folder vehicle dataset into deterministic train/val/test splits.",
    )
    split_parser.add_argument("--source-dir", type=Path, required=True)
    split_parser.add_argument("--output-dir", type=Path, required=True)
    split_parser.add_argument("--train-ratio", type=float, default=0.70)
    split_parser.add_argument("--val-ratio", type=float, default=0.20)
    split_parser.add_argument("--test-ratio", type=float, default=0.10)
    split_parser.add_argument("--seed", type=int, default=42)
    split_parser.add_argument("--no-verify-images", action="store_true")
    split_parser.add_argument("--dry-run", action="store_true")

    audit_parser = subparsers.add_parser(
        "audit-plates",
        help="Audit a YOLO license plate dataset (images, labels, bounding boxes).",
    )
    audit_parser.add_argument("--dataset-dir", type=Path, required=True)
    audit_parser.add_argument(
        "--splits",
        nargs="+",
        default=["train", "val", "test"],
    )
    audit_parser.add_argument("--expected-class-id", type=int, default=PLATE_CLASS_ID)
    audit_parser.add_argument("--no-verify-images", action="store_true")

    manifest_parser = subparsers.add_parser(
        "manifest",
        help="Generate a JSON inventory manifest for a classification or plate dataset.",
    )
    manifest_parser.add_argument("--dataset-dir", type=Path, required=True)
    manifest_parser.add_argument("--output-path", type=Path, required=True)
    manifest_parser.add_argument(
        "--dataset-type",
        choices=sorted(_VALID_DATASET_TYPES),
        default="classification",
    )

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for dataset preparation, auditing, and manifest generation."""
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    try:
        if args.command == "split-classifier":
            report = split_classification_dataset(
                args.source_dir,
                args.output_dir,
                train_ratio=args.train_ratio,
                val_ratio=args.val_ratio,
                test_ratio=args.test_ratio,
                seed=args.seed,
                verify_images=not args.no_verify_images,
                dry_run=args.dry_run,
            )
            print(json.dumps(report.to_dict(), indent=2, ensure_ascii=False))
            return 0

        if args.command == "audit-plates":
            audit = audit_plate_dataset(
                args.dataset_dir,
                splits=tuple(args.splits),
                expected_class_id=args.expected_class_id,
                verify_images=not args.no_verify_images,
            )
            print(json.dumps(audit.to_dict(), indent=2, ensure_ascii=False))
            return 0 if audit.valid else 1

        if args.command == "manifest":
            manifest = generate_sample_dataset_manifest(
                args.dataset_dir,
                args.output_path,
                dataset_type=args.dataset_type,
            )
            print(json.dumps(manifest.to_dict(), indent=2, ensure_ascii=False))
            return 0
    except (TrainingSecurityError, TrainingConfigError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
