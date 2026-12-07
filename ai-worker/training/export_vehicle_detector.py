"""Export pretrained YOLO11 vehicle detector weights to ONNX for ai-worker."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

if __package__ in (None, ""):
    _AI_WORKER_DIR = Path(__file__).resolve().parent.parent
    if str(_AI_WORKER_DIR) not in sys.path:
        sys.path.insert(0, str(_AI_WORKER_DIR))

from app.detector import COCO_VEHICLE_CLASSES, YOLO_INPUT_SIZE
from training.common import (
    DEFAULT_MODELS_DIR,
    DEFAULT_ONNX_OPSET,
    MissingTrainingDependencyError,
    OnnxExportResult,
    TrainingConfigError,
    TrainingSecurityError,
    export_ultralytics_model_to_onnx,
    resolve_safe_path,
    validate_output_dir,
    write_json_atomic,
)

DEFAULT_VEHICLE_BASE_MODEL: str = "yolo11n.pt"
DEFAULT_VEHICLE_OUTPUT_FILENAME: str = "vehicle_detector.onnx"
DEFAULT_VEHICLE_META_FILENAME: str = "vehicle_detector_meta.json"
COCO_VEHICLE_CLASS_MAPPING: dict[int, str] = dict(COCO_VEHICLE_CLASSES)


@dataclass(frozen=True)
class VehicleDetectorExportSummary:
    """Summary of an exported vehicle detector ONNX artifact and its metadata."""

    export_result: OnnxExportResult
    meta_path: Path | None
    coco_vehicle_classes: dict[int, str]
    exported_at: str

    def to_dict(self) -> dict[str, object]:
        """Serialize the export summary into a JSON-compatible dictionary."""
        return {
            "model_type": "vehicle_detector",
            "source_weights": self.export_result.source_weights,
            "output_path": str(self.export_result.output_path),
            "meta_path": str(self.meta_path) if self.meta_path is not None else None,
            "imgsz": self.export_result.imgsz,
            "opset": self.export_result.opset,
            "simplify": self.export_result.simplify,
            "dynamic": False,
            "half": False,
            "nms": False,
            "file_size_bytes": self.export_result.file_size_bytes,
            "sha256": self.export_result.sha256,
            "coco_vehicle_classes": {
                str(class_id): label for class_id, label in self.coco_vehicle_classes.items()
            },
            "exported_at": self.exported_at,
        }


def export_vehicle_detector(
    *,
    weights: Path | str = DEFAULT_VEHICLE_BASE_MODEL,
    output_dir: Path | str = DEFAULT_MODELS_DIR,
    output_filename: str = DEFAULT_VEHICLE_OUTPUT_FILENAME,
    meta_filename: str | None = DEFAULT_VEHICLE_META_FILENAME,
    imgsz: int = YOLO_INPUT_SIZE,
    opset: int = DEFAULT_ONNX_OPSET,
    simplify: bool = True,
    verify_onnx: bool = False,
    allowed_root: Path | str | None = None,
    yolo_factory: Callable[[str], Any] | None = None,
) -> VehicleDetectorExportSummary:
    """Export a YOLO vehicle detector to ONNX with decoder-compatible settings."""
    resolved_output_dir = validate_output_dir(
        output_dir,
        create=True,
        allowed_root=allowed_root,
    )
    target_onnx_path = resolve_safe_path(
        resolved_output_dir,
        output_filename,
        field_name="output_filename",
    )
    target_meta_path: Path | None = None
    if meta_filename is not None:
        target_meta_path = resolve_safe_path(
            resolved_output_dir,
            meta_filename,
            field_name="meta_filename",
        )

    export_result = export_ultralytics_model_to_onnx(
        weights,
        target_onnx_path,
        imgsz=imgsz,
        opset=opset,
        simplify=simplify,
        dynamic=False,
        half=False,
        nms=False,
        verify_onnx=verify_onnx,
        yolo_factory=yolo_factory,
    )

    summary = VehicleDetectorExportSummary(
        export_result=export_result,
        meta_path=target_meta_path,
        coco_vehicle_classes=dict(COCO_VEHICLE_CLASS_MAPPING),
        exported_at=datetime.now(timezone.utc).isoformat(),
    )

    if target_meta_path is not None:
        write_json_atomic(target_meta_path, summary.to_dict())

    return summary


def build_arg_parser() -> argparse.ArgumentParser:
    """Build the CLI argument parser for vehicle detector ONNX export."""
    parser = argparse.ArgumentParser(
        description="Export a YOLO11 vehicle detector to ONNX compatible with ai-worker.",
    )
    parser.add_argument(
        "--weights",
        default=DEFAULT_VEHICLE_BASE_MODEL,
        help="Pretrained YOLO alias or local .pt checkpoint (default: yolo11n.pt).",
    )
    parser.add_argument(
        "--output-dir",
        default=str(DEFAULT_MODELS_DIR),
        help="Target directory for exported ONNX and metadata files.",
    )
    parser.add_argument(
        "--output-filename",
        default=DEFAULT_VEHICLE_OUTPUT_FILENAME,
        help="Output ONNX filename inside --output-dir.",
    )
    parser.add_argument(
        "--meta-filename",
        default=DEFAULT_VEHICLE_META_FILENAME,
        help="Metadata JSON filename inside --output-dir.",
    )
    parser.add_argument(
        "--no-meta",
        action="store_true",
        help="Skip writing the metadata JSON sidecar file.",
    )
    parser.add_argument(
        "--imgsz",
        type=int,
        default=YOLO_INPUT_SIZE,
        help=f"Square input image size for ONNX export (default: {YOLO_INPUT_SIZE}).",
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
    """CLI entry point for exporting the vehicle detector ONNX model."""
    parser = build_arg_parser()
    args = parser.parse_args(argv)
    try:
        summary = export_vehicle_detector(
            weights=args.weights,
            output_dir=args.output_dir,
            output_filename=args.output_filename,
            meta_filename=None if args.no_meta else args.meta_filename,
            imgsz=args.imgsz,
            opset=args.opset,
            simplify=not args.no_simplify,
        )
    except (TrainingSecurityError, TrainingConfigError, MissingTrainingDependencyError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(json.dumps(summary.to_dict(), indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
