"""Offline evaluation and benchmarking for the AI Smart Road Surveillance pipeline."""

from __future__ import annotations

import argparse
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sys
import time

if __package__ in (None, ""):
    _WORKER_ROOT = str(Path(__file__).resolve().parent.parent)
    if _WORKER_ROOT not in sys.path:
        sys.path.insert(0, _WORKER_ROOT)

from app.color_estimator import ColorEstimator
from app.detector import YoloOnnxDetector, compute_iou
from app.models import BoundingBox
from app.ocr_engine import RapidOcrEngine, normalize_plate
from app.pipeline import (
    DEFAULT_MAX_UPLOAD_BYTES,
    InferencePipeline,
    validate_identifier,
)
from app.vehicle_classifier import VehicleClassifier
from training.common import (
    DEFAULT_MODELS_DIR,
    MAX_MANIFEST_FILE_BYTES,
    TrainingConfigError,
    TrainingSecurityError,
    format_canonical_make_model,
    resolve_safe_path,
    write_json_atomic,
    write_text_atomic,
)

DEFAULT_CAMERA_ID = "maarif-eval"
DEFAULT_IOU_THRESHOLD = 0.50
DEFAULT_VEHICLE_CONF_THRESHOLD = 0.35
DEFAULT_PLATE_CONF_THRESHOLD = 0.35
DEFAULT_CLASSIFIER_CONF_THRESHOLD = 0.60


@dataclass(frozen=True)
class DetectionSample:
    """Paired prediction and ground-truth bounding boxes for a single image."""

    predicted_bbox: BoundingBox | None
    ground_truth_bbox: BoundingBox | None
    confidence: float = 1.0
    predicted_label: str | None = None
    ground_truth_label: str | None = None


@dataclass(frozen=True)
class DetectionMetricsReport:
    """Aggregated object detection metrics at a fixed IoU threshold."""

    total_ground_truth: int
    total_predicted: int
    true_positives: int
    false_positives: int
    false_negatives: int
    precision: float
    recall: float
    f1_score: float
    ap50: float
    mean_iou: float
    iou_threshold: float

    def to_dict(self) -> dict[str, object]:
        return {
            "total_ground_truth": self.total_ground_truth,
            "total_predicted": self.total_predicted,
            "true_positives": self.true_positives,
            "false_positives": self.false_positives,
            "false_negatives": self.false_negatives,
            "precision": self.precision,
            "recall": self.recall,
            "f1_score": self.f1_score,
            "ap50": self.ap50,
            "mean_iou": self.mean_iou,
            "iou_threshold": self.iou_threshold,
        }


@dataclass(frozen=True)
class ClassificationMetricsReport:
    """Aggregated top-1 and macro-F1 classification metrics with rejection stats."""

    total_samples: int
    predicted_samples: int
    rejected_samples: int
    correct_predictions: int
    top1_accuracy: float
    answered_accuracy: float
    macro_f1: float
    rejection_rate: float

    def to_dict(self) -> dict[str, object]:
        return {
            "total_samples": self.total_samples,
            "predicted_samples": self.predicted_samples,
            "rejected_samples": self.rejected_samples,
            "correct_predictions": self.correct_predictions,
            "top1_accuracy": self.top1_accuracy,
            "answered_accuracy": self.answered_accuracy,
            "macro_f1": self.macro_f1,
            "rejection_rate": self.rejection_rate,
        }


@dataclass(frozen=True)
class OcrMetricsReport:
    """Aggregated license plate OCR accuracy, Levenshtein distance and CER."""

    total_samples: int
    answered_samples: int
    exact_matches: int
    exact_match_rate: float
    mean_edit_distance: float
    mean_cer: float

    def to_dict(self) -> dict[str, object]:
        return {
            "total_samples": self.total_samples,
            "answered_samples": self.answered_samples,
            "exact_matches": self.exact_matches,
            "exact_match_rate": self.exact_match_rate,
            "mean_edit_distance": self.mean_edit_distance,
            "mean_cer": self.mean_cer,
        }


@dataclass(frozen=True)
class LatencyStatsReport:
    """Summary latency statistics in milliseconds and throughput in FPS."""

    sample_count: int
    mean_ms: float
    p50_ms: float
    p95_ms: float
    max_ms: float
    fps: float

    def to_dict(self) -> dict[str, object]:
        return {
            "sample_count": self.sample_count,
            "mean_ms": self.mean_ms,
            "p50_ms": self.p50_ms,
            "p95_ms": self.p95_ms,
            "max_ms": self.max_ms,
            "fps": self.fps,
        }


@dataclass(frozen=True)
class GroundTruthSample:
    """Single annotated image entry loaded from an evaluation manifest."""

    sample_id: str
    image_path: Path
    camera_id: str = DEFAULT_CAMERA_ID
    expected_plate: str | None = None
    expected_category: str | None = None
    expected_marque: str | None = None
    expected_modele: str | None = None
    expected_vehicle_bbox: BoundingBox | None = None
    expected_plate_bbox: BoundingBox | None = None


@dataclass(frozen=True)
class PipelineEvaluationReport:
    """Complete evaluation report across detection, classification, OCR and latency."""

    manifest_path: str
    sample_count: int
    iou_threshold: float
    model_status: dict[str, bool]
    vehicle_detection: DetectionMetricsReport
    plate_detection: DetectionMetricsReport
    vehicle_category: ClassificationMetricsReport
    make_model: ClassificationMetricsReport
    ocr: OcrMetricsReport
    latency: LatencyStatsReport
    generated_at: str

    def to_dict(self) -> dict[str, object]:
        return {
            "manifest_path": self.manifest_path,
            "sample_count": self.sample_count,
            "iou_threshold": self.iou_threshold,
            "model_status": dict(self.model_status),
            "vehicle_detection": self.vehicle_detection.to_dict(),
            "plate_detection": self.plate_detection.to_dict(),
            "vehicle_category": self.vehicle_category.to_dict(),
            "make_model": self.make_model.to_dict(),
            "ocr": self.ocr.to_dict(),
            "latency": self.latency.to_dict(),
            "generated_at": self.generated_at,
        }


def _validate_iou_threshold(iou_threshold: float) -> float:
    if isinstance(iou_threshold, bool) or not isinstance(iou_threshold, (int, float)):
        raise ValueError("iou_threshold doit être un nombre réel.")
    value = float(iou_threshold)
    if not math.isfinite(value) or value <= 0.0 or value > 1.0:
        raise ValueError("iou_threshold doit être dans l'intervalle ]0.0, 1.0].")
    return value


def _normalize_label(label: str | None) -> str | None:
    if label is None:
        return None
    stripped = label.strip()
    return stripped if stripped else None


def _is_detection_match(
    sample: DetectionSample,
    iou_threshold: float,
    check_label: bool,
) -> tuple[bool, float]:
    if sample.predicted_bbox is None or sample.ground_truth_bbox is None:
        return False, 0.0

    iou = compute_iou(sample.predicted_bbox, sample.ground_truth_bbox)
    if iou < iou_threshold:
        return False, iou

    if check_label:
        pred_label = _normalize_label(sample.predicted_label)
        gt_label = _normalize_label(sample.ground_truth_label)
        if pred_label is None or gt_label is None:
            return False, iou
        if pred_label.upper() != gt_label.upper():
            return False, iou

    return True, iou


def levenshtein_distance(source: str, target: str) -> int:
    """Compute exact Levenshtein edit distance between two strings."""
    if source == target:
        return 0
    if not source:
        return len(target)
    if not target:
        return len(source)

    if len(source) < len(target):
        source, target = target, source

    previous_row = list(range(len(target) + 1))
    for row_idx, source_char in enumerate(source, start=1):
        current_row = [row_idx]
        for col_idx, target_char in enumerate(target, start=1):
            insert_cost = current_row[col_idx - 1] + 1
            delete_cost = previous_row[col_idx] + 1
            replace_cost = previous_row[col_idx - 1] + (source_char != target_char)
            current_row.append(min(insert_cost, delete_cost, replace_cost))
        previous_row = current_row

    return previous_row[-1]


def compute_ap50(
    samples: Sequence[DetectionSample],
    *,
    iou_threshold: float = DEFAULT_IOU_THRESHOLD,
    check_label: bool = False,
) -> float:
    """Compute interpolated Average Precision at the given IoU threshold."""
    threshold = _validate_iou_threshold(iou_threshold)
    total_ground_truth = sum(
        1 for sample in samples if sample.ground_truth_bbox is not None
    )
    predicted_samples = [
        sample for sample in samples if sample.predicted_bbox is not None
    ]
    if total_ground_truth == 0 or not predicted_samples:
        return 0.0

    ordered = sorted(
        predicted_samples,
        key=lambda item: float(item.confidence),
        reverse=True,
    )
    recalls: list[float] = []
    precisions: list[float] = []
    true_positives = 0
    false_positives = 0

    for sample in ordered:
        matched, _ = _is_detection_match(sample, threshold, check_label)
        if matched:
            true_positives += 1
        else:
            false_positives += 1
        precisions.append(true_positives / (true_positives + false_positives))
        recalls.append(true_positives / total_ground_truth)

    monotone_recalls = [0.0, *recalls, 1.0]
    monotone_precisions = [0.0, *precisions, 0.0]
    for idx in range(len(monotone_precisions) - 2, -1, -1):
        monotone_precisions[idx] = max(
            monotone_precisions[idx],
            monotone_precisions[idx + 1],
        )

    area = 0.0
    for idx in range(1, len(monotone_recalls)):
        delta_recall = monotone_recalls[idx] - monotone_recalls[idx - 1]
        if delta_recall > 0.0:
            area += delta_recall * monotone_precisions[idx]

    return round(area, 4)


def compute_detection_metrics(
    samples: Sequence[DetectionSample],
    *,
    iou_threshold: float = DEFAULT_IOU_THRESHOLD,
    check_label: bool = False,
) -> DetectionMetricsReport:
    """Compute precision, recall, F1, AP and mean IoU for paired detection samples."""
    threshold = _validate_iou_threshold(iou_threshold)
    total_ground_truth = sum(
        1 for sample in samples if sample.ground_truth_bbox is not None
    )
    total_predicted = sum(
        1 for sample in samples if sample.predicted_bbox is not None
    )

    true_positives = 0
    false_positives = 0
    paired_ious: list[float] = []

    for sample in samples:
        if sample.predicted_bbox is None:
            continue
        matched, iou = _is_detection_match(sample, threshold, check_label)
        if matched:
            true_positives += 1
        else:
            false_positives += 1
        if sample.ground_truth_bbox is not None:
            paired_ious.append(iou)

    false_negatives = max(0, total_ground_truth - true_positives)
    precision = true_positives / total_predicted if total_predicted > 0 else 0.0
    recall = true_positives / total_ground_truth if total_ground_truth > 0 else 0.0
    f1_score = (
        (2.0 * precision * recall) / (precision + recall)
        if (precision + recall) > 0.0
        else 0.0
    )
    ap50 = compute_ap50(
        samples,
        iou_threshold=threshold,
        check_label=check_label,
    )
    mean_iou = sum(paired_ious) / len(paired_ious) if paired_ious else 0.0

    return DetectionMetricsReport(
        total_ground_truth=total_ground_truth,
        total_predicted=total_predicted,
        true_positives=true_positives,
        false_positives=false_positives,
        false_negatives=false_negatives,
        precision=round(precision, 4),
        recall=round(recall, 4),
        f1_score=round(f1_score, 4),
        ap50=ap50,
        mean_iou=round(mean_iou, 4),
        iou_threshold=round(threshold, 4),
    )


def compute_classification_metrics(
    ground_truths: Sequence[str],
    predictions: Sequence[str | None],
) -> ClassificationMetricsReport:
    """Compute top-1 accuracy, answered accuracy, macro-F1 and rejection rate."""
    if len(ground_truths) != len(predictions):
        raise ValueError(
            "ground_truths et predictions doivent avoir la même longueur."
        )
    if not ground_truths:
        return ClassificationMetricsReport(
            total_samples=0,
            predicted_samples=0,
            rejected_samples=0,
            correct_predictions=0,
            top1_accuracy=0.0,
            answered_accuracy=0.0,
            macro_f1=0.0,
            rejection_rate=0.0,
        )

    pairs: list[tuple[str, str | None]] = []
    for raw_gt, raw_pred in zip(ground_truths, predictions):
        gt_label = _normalize_label(raw_gt)
        if gt_label is None:
            raise ValueError("Les labels de vérité terrain ne peuvent pas être vides.")
        pairs.append((gt_label, _normalize_label(raw_pred)))

    total_samples = len(pairs)
    predicted_samples = sum(1 for _, pred in pairs if pred is not None)
    rejected_samples = total_samples - predicted_samples
    correct_predictions = sum(1 for gt, pred in pairs if pred == gt)

    top1_accuracy = correct_predictions / total_samples
    answered_accuracy = (
        correct_predictions / predicted_samples if predicted_samples > 0 else 0.0
    )
    rejection_rate = rejected_samples / total_samples

    classes = sorted({gt for gt, _ in pairs})
    class_f1_scores: list[float] = []
    for cls in classes:
        tp = sum(1 for gt, pred in pairs if gt == cls and pred == cls)
        fp = sum(1 for gt, pred in pairs if gt != cls and pred == cls)
        fn = sum(1 for gt, pred in pairs if gt == cls and pred != cls)
        cls_precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        cls_recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        cls_f1 = (
            (2.0 * cls_precision * cls_recall) / (cls_precision + cls_recall)
            if (cls_precision + cls_recall) > 0.0
            else 0.0
        )
        class_f1_scores.append(cls_f1)

    macro_f1 = (
        sum(class_f1_scores) / len(class_f1_scores) if class_f1_scores else 0.0
    )

    return ClassificationMetricsReport(
        total_samples=total_samples,
        predicted_samples=predicted_samples,
        rejected_samples=rejected_samples,
        correct_predictions=correct_predictions,
        top1_accuracy=round(top1_accuracy, 4),
        answered_accuracy=round(answered_accuracy, 4),
        macro_f1=round(macro_f1, 4),
        rejection_rate=round(rejection_rate, 4),
    )


def compute_ocr_metrics(
    expected_plates: Sequence[str],
    predicted_plates: Sequence[str | None],
) -> OcrMetricsReport:
    """Compute normalized exact match rate, mean Levenshtein distance and mean CER."""
    if len(expected_plates) != len(predicted_plates):
        raise ValueError(
            "expected_plates et predicted_plates doivent avoir la même longueur."
        )

    normalized_pairs: list[tuple[str, str | None]] = []
    for raw_expected, raw_predicted in zip(expected_plates, predicted_plates):
        norm_expected = normalize_plate(raw_expected)
        if norm_expected is None:
            continue
        normalized_pairs.append((norm_expected, normalize_plate(raw_predicted)))

    total_samples = len(normalized_pairs)
    if total_samples == 0:
        return OcrMetricsReport(
            total_samples=0,
            answered_samples=0,
            exact_matches=0,
            exact_match_rate=0.0,
            mean_edit_distance=0.0,
            mean_cer=0.0,
        )

    answered_samples = 0
    exact_matches = 0
    total_edit_distance = 0
    total_cer = 0.0

    for expected, predicted in normalized_pairs:
        if predicted is not None:
            answered_samples += 1
        if predicted == expected:
            exact_matches += 1
        distance = levenshtein_distance(expected, predicted or "")
        total_edit_distance += distance
        total_cer += distance / len(expected)

    return OcrMetricsReport(
        total_samples=total_samples,
        answered_samples=answered_samples,
        exact_matches=exact_matches,
        exact_match_rate=round(exact_matches / total_samples, 4),
        mean_edit_distance=round(total_edit_distance / total_samples, 4),
        mean_cer=round(total_cer / total_samples, 4),
    )


def _linear_percentile(sorted_values: Sequence[float], quantile: float) -> float:
    if len(sorted_values) == 1:
        return sorted_values[0]
    position = (len(sorted_values) - 1) * quantile
    lower_idx = math.floor(position)
    upper_idx = math.ceil(position)
    if lower_idx == upper_idx:
        return sorted_values[lower_idx]
    weight = position - lower_idx
    return (
        sorted_values[lower_idx] * (1.0 - weight)
        + sorted_values[upper_idx] * weight
    )


def compute_latency_stats(latencies_ms: Sequence[float]) -> LatencyStatsReport:
    """Compute mean, P50, P95, max latency (ms) and throughput (FPS)."""
    if not latencies_ms:
        return LatencyStatsReport(
            sample_count=0,
            mean_ms=0.0,
            p50_ms=0.0,
            p95_ms=0.0,
            max_ms=0.0,
            fps=0.0,
        )

    validated: list[float] = []
    for raw_value in latencies_ms:
        if isinstance(raw_value, bool) or not isinstance(raw_value, (int, float)):
            raise ValueError("Chaque latence doit être un nombre réel positif.")
        value = float(raw_value)
        if not math.isfinite(value) or value < 0.0:
            raise ValueError("Les latences doivent être finies et >= 0.")
        validated.append(value)

    ordered = sorted(validated)
    sample_count = len(ordered)
    mean_ms = sum(ordered) / sample_count
    p50_ms = _linear_percentile(ordered, 0.50)
    p95_ms = _linear_percentile(ordered, 0.95)
    max_ms = ordered[-1]
    fps = (1000.0 / mean_ms) if mean_ms > 0.0 else 0.0

    return LatencyStatsReport(
        sample_count=sample_count,
        mean_ms=round(mean_ms, 4),
        p50_ms=round(p50_ms, 4),
        p95_ms=round(p95_ms, 4),
        max_ms=round(max_ms, 4),
        fps=round(fps, 4),
    )


def _parse_optional_string(
    entry: Mapping[str, object],
    field_name: str,
) -> str | None:
    raw = entry.get(field_name)
    if raw is None:
        return None
    if not isinstance(raw, str):
        raise TrainingConfigError(f"Champ '{field_name}' invalide : chaîne attendue.")
    stripped = raw.strip()
    return stripped if stripped else None


def _parse_optional_bbox(
    entry: Mapping[str, object],
    field_name: str,
) -> BoundingBox | None:
    raw = entry.get(field_name)
    if raw is None:
        return None
    if not isinstance(raw, (list, tuple)) or len(raw) != 4:
        raise TrainingConfigError(
            f"Champ '{field_name}' invalide : attendu [x1, y1, x2, y2]."
        )

    coords: list[int] = []
    for coord in raw:
        if isinstance(coord, bool) or not isinstance(coord, (int, float)):
            raise TrainingConfigError(
                f"Coordonnée non numérique dans '{field_name}'."
            )
        numeric = float(coord)
        if not math.isfinite(numeric):
            raise TrainingConfigError(
                f"Coordonnée non finie dans '{field_name}'."
            )
        coords.append(int(round(numeric)))

    x1, y1, x2, y2 = coords
    if x1 < 0 or y1 < 0 or x2 <= x1 or y2 <= y1:
        raise TrainingConfigError(
            f"Boîte englobante '{field_name}' invalide : attendu 0 <= x1 < x2 et 0 <= y1 < y2."
        )
    return BoundingBox(x1=x1, y1=y1, x2=x2, y2=y2)


def _parse_manifest_sample(
    raw_entry: object,
    index: int,
    base_images_dir: Path,
) -> GroundTruthSample:
    if not isinstance(raw_entry, Mapping):
        raise TrainingConfigError(
            f"Entrée #{index} du manifeste invalide : objet JSON attendu."
        )

    raw_sample_id = raw_entry.get("sample_id")
    if raw_sample_id is None:
        sample_id = f"sample-{index:04d}"
    elif isinstance(raw_sample_id, str):
        sample_id = validate_identifier(raw_sample_id, "sample_id")
    else:
        raise TrainingConfigError(
            f"Entrée #{index} : 'sample_id' doit être une chaîne."
        )

    raw_image_path = raw_entry.get("image_path")
    if not isinstance(raw_image_path, str) or not raw_image_path.strip():
        raise TrainingConfigError(
            f"Entrée '{sample_id}' : 'image_path' est obligatoire."
        )
    resolved_image_path = resolve_safe_path(base_images_dir, raw_image_path)

    raw_camera_id = raw_entry.get("camera_id", DEFAULT_CAMERA_ID)
    if not isinstance(raw_camera_id, str):
        raise TrainingConfigError(
            f"Entrée '{sample_id}' : 'camera_id' doit être une chaîne."
        )
    camera_id = validate_identifier(raw_camera_id, "camera_id")

    return GroundTruthSample(
        sample_id=sample_id,
        image_path=resolved_image_path,
        camera_id=camera_id,
        expected_plate=_parse_optional_string(raw_entry, "expected_plate"),
        expected_category=_parse_optional_string(raw_entry, "expected_category"),
        expected_marque=_parse_optional_string(raw_entry, "expected_marque"),
        expected_modele=_parse_optional_string(raw_entry, "expected_modele"),
        expected_vehicle_bbox=_parse_optional_bbox(raw_entry, "expected_vehicle_bbox"),
        expected_plate_bbox=_parse_optional_bbox(raw_entry, "expected_plate_bbox"),
    )


def load_ground_truth_manifest(
    manifest_path: Path | str,
    *,
    images_root: Path | str | None = None,
) -> list[GroundTruthSample]:
    """Load and validate an evaluation manifest with confined image paths."""
    manifest_file = Path(manifest_path).resolve()
    if not manifest_file.is_file():
        raise TrainingConfigError(
            f"Manifeste d'évaluation introuvable : {manifest_file}"
        )

    file_size = manifest_file.stat().st_size
    if file_size > MAX_MANIFEST_FILE_BYTES:
        raise TrainingSecurityError(
            f"Manifeste trop volumineux ({file_size} octets > {MAX_MANIFEST_FILE_BYTES})."
        )

    try:
        payload = json.loads(manifest_file.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise TrainingConfigError(
            f"Impossible de lire le manifeste JSON : {exc}"
        ) from exc

    if isinstance(payload, list):
        raw_samples = payload
    elif isinstance(payload, Mapping) and isinstance(payload.get("samples"), list):
        raw_samples = payload["samples"]
    else:
        raise TrainingConfigError(
            "Le manifeste doit être une liste JSON ou un objet contenant la clé 'samples'."
        )

    base_images_dir = (
        Path(images_root).resolve()
        if images_root is not None
        else manifest_file.parent
    )

    return [
        _parse_manifest_sample(entry, idx, base_images_dir)
        for idx, entry in enumerate(raw_samples)
    ]


def evaluate_ground_truth_manifest(
    manifest_path: Path | str,
    pipeline: InferencePipeline,
    *,
    images_root: Path | str | None = None,
    iou_threshold: float = DEFAULT_IOU_THRESHOLD,
    clock_fn: Callable[[], float] = time.perf_counter,
) -> PipelineEvaluationReport:
    """Run offline inference on a ground-truth manifest and aggregate all metrics."""
    threshold = _validate_iou_threshold(iou_threshold)
    resolved_manifest = Path(manifest_path).resolve()
    samples = load_ground_truth_manifest(
        resolved_manifest,
        images_root=images_root,
    )

    vehicle_samples: list[DetectionSample] = []
    plate_samples: list[DetectionSample] = []
    category_gts: list[str] = []
    category_preds: list[str | None] = []
    make_model_gts: list[str] = []
    make_model_preds: list[str | None] = []
    ocr_gts: list[str] = []
    ocr_preds: list[str | None] = []
    latencies_ms: list[float] = []

    for sample in samples:
        if not sample.image_path.is_file():
            raise TrainingConfigError(
                f"Image d'évaluation introuvable : {sample.image_path}"
            )
        image_size = sample.image_path.stat().st_size
        if image_size > DEFAULT_MAX_UPLOAD_BYTES:
            raise TrainingSecurityError(
                f"Image '{sample.image_path.name}' trop volumineuse "
                f"({image_size} octets > {DEFAULT_MAX_UPLOAD_BYTES})."
            )

        jpeg_bytes = sample.image_path.read_bytes()
        started = clock_fn()
        execution = pipeline.analyze_jpeg(
            jpeg_bytes=jpeg_bytes,
            camera_id=sample.camera_id,
            image_s3_key=f"eval/{sample.sample_id}.jpg",
            event_id=sample.sample_id,
            send_to_backend=False,
        )
        elapsed_ms = max(0.0, (clock_fn() - started) * 1000.0)
        latencies_ms.append(elapsed_ms)

        analysis = execution.analysis
        if sample.expected_vehicle_bbox is not None:
            vehicle_samples.append(
                DetectionSample(
                    predicted_bbox=(
                        analysis.vehicle.bbox if analysis.vehicle is not None else None
                    ),
                    ground_truth_bbox=sample.expected_vehicle_bbox,
                    confidence=(
                        analysis.vehicle.confidence
                        if analysis.vehicle is not None
                        else 0.0
                    ),
                    predicted_label=analysis.categorie_ia,
                    ground_truth_label=sample.expected_category,
                )
            )

        if sample.expected_plate_bbox is not None:
            plate_samples.append(
                DetectionSample(
                    predicted_bbox=(
                        analysis.plate.bbox if analysis.plate is not None else None
                    ),
                    ground_truth_bbox=sample.expected_plate_bbox,
                    confidence=(
                        analysis.plate.confidence if analysis.plate is not None else 0.0
                    ),
                )
            )

        if sample.expected_category is not None:
            category_gts.append(sample.expected_category.upper())
            category_preds.append(
                analysis.categorie_ia.upper()
                if analysis.categorie_ia is not None
                else None
            )

        if sample.expected_marque is not None and sample.expected_modele is not None:
            make_model_gts.append(
                format_canonical_make_model(
                    sample.expected_marque,
                    sample.expected_modele,
                )
            )
            if analysis.marque_ia is not None and analysis.modele_ia is not None:
                make_model_preds.append(
                    format_canonical_make_model(
                        analysis.marque_ia,
                        analysis.modele_ia,
                    )
                )
            else:
                make_model_preds.append(None)

        if sample.expected_plate is not None:
            ocr_gts.append(sample.expected_plate)
            ocr_preds.append(analysis.matricule_lu)

    generated_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    return PipelineEvaluationReport(
        manifest_path=str(resolved_manifest),
        sample_count=len(samples),
        iou_threshold=round(threshold, 4),
        model_status=pipeline.model_status(),
        vehicle_detection=compute_detection_metrics(
            vehicle_samples,
            iou_threshold=threshold,
            check_label=False,
        ),
        plate_detection=compute_detection_metrics(
            plate_samples,
            iou_threshold=threshold,
            check_label=False,
        ),
        vehicle_category=compute_classification_metrics(
            category_gts,
            category_preds,
        ),
        make_model=compute_classification_metrics(
            make_model_gts,
            make_model_preds,
        ),
        ocr=compute_ocr_metrics(ocr_gts, ocr_preds),
        latency=compute_latency_stats(latencies_ms),
        generated_at=generated_at,
    )


def _format_pct(value: float) -> str:
    return f"{value * 100.0:.2f} %"


def render_markdown_report(report: PipelineEvaluationReport) -> str:
    """Render a French Markdown summary table ready for the PFA report."""
    vehicle_det = report.vehicle_detection
    plate_det = report.plate_detection
    cat_cls = report.vehicle_category
    mm_cls = report.make_model
    ocr = report.ocr
    lat = report.latency
    models_summary = ", ".join(
        f"`{name}`={'OK' if loaded else 'absent'}"
        for name, loaded in sorted(report.model_status.items())
    )

    lines = [
        "# Rapport d'évaluation du pipeline IA",
        "",
        f"- **Manifeste** : `{report.manifest_path}`",
        f"- **Échantillons évalués** : {report.sample_count}",
        f"- **Seuil IoU** : {report.iou_threshold:.2f}",
        f"- **Modèles ONNX** : {models_summary or 'aucun'}",
        f"- **Généré le (UTC)** : `{report.generated_at}`",
        "",
        "## 1. Détection d'objets",
        "",
        "| Tâche | GT | Prédits | TP | FP | FN | Précision | Rappel | F1 | AP@IoU | IoU moyen |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
        (
            f"| Véhicules | {vehicle_det.total_ground_truth} | {vehicle_det.total_predicted} "
            f"| {vehicle_det.true_positives} | {vehicle_det.false_positives} "
            f"| {vehicle_det.false_negatives} | {_format_pct(vehicle_det.precision)} "
            f"| {_format_pct(vehicle_det.recall)} | {_format_pct(vehicle_det.f1_score)} "
            f"| {_format_pct(vehicle_det.ap50)} | {vehicle_det.mean_iou:.4f} |"
        ),
        (
            f"| Plaques | {plate_det.total_ground_truth} | {plate_det.total_predicted} "
            f"| {plate_det.true_positives} | {plate_det.false_positives} "
            f"| {plate_det.false_negatives} | {_format_pct(plate_det.precision)} "
            f"| {_format_pct(plate_det.recall)} | {_format_pct(plate_det.f1_score)} "
            f"| {_format_pct(plate_det.ap50)} | {plate_det.mean_iou:.4f} |"
        ),
        "",
        "## 2. Classification",
        "",
        "| Tâche | Échantillons | Prédits | Rejetés | Exactitude Top-1 | Exactitude répondue | Macro-F1 | Taux de rejet |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
        (
            f"| Catégorie véhicule | {cat_cls.total_samples} | {cat_cls.predicted_samples} "
            f"| {cat_cls.rejected_samples} | {_format_pct(cat_cls.top1_accuracy)} "
            f"| {_format_pct(cat_cls.answered_accuracy)} | {_format_pct(cat_cls.macro_f1)} "
            f"| {_format_pct(cat_cls.rejection_rate)} |"
        ),
        (
            f"| Marque / Modèle | {mm_cls.total_samples} | {mm_cls.predicted_samples} "
            f"| {mm_cls.rejected_samples} | {_format_pct(mm_cls.top1_accuracy)} "
            f"| {_format_pct(mm_cls.answered_accuracy)} | {_format_pct(mm_cls.macro_f1)} "
            f"| {_format_pct(mm_cls.rejection_rate)} |"
        ),
        "",
        "## 3. Reconnaissance optique des plaques (OCR)",
        "",
        "| Échantillons | Plaques lues | Correspondances exactes | Taux exact | Distance Levenshtein moy. | CER moyen |",
        "| ---: | ---: | ---: | ---: | ---: | ---: |",
        (
            f"| {ocr.total_samples} | {ocr.answered_samples} | {ocr.exact_matches} "
            f"| {_format_pct(ocr.exact_match_rate)} | {ocr.mean_edit_distance:.4f} "
            f"| {_format_pct(ocr.mean_cer)} |"
        ),
        "",
        "## 4. Latence et débit CPU",
        "",
        "| Échantillons | Moyenne (ms) | Médiane P50 (ms) | P95 (ms) | Max (ms) | Débit (FPS) |",
        "| ---: | ---: | ---: | ---: | ---: | ---: |",
        (
            f"| {lat.sample_count} | {lat.mean_ms:.2f} | {lat.p50_ms:.2f} "
            f"| {lat.p95_ms:.2f} | {lat.max_ms:.2f} | {lat.fps:.2f} |"
        ),
        "",
    ]
    return "\n".join(lines)


def export_evaluation_reports(
    report: PipelineEvaluationReport,
    *,
    output_json_path: Path | str | None = None,
    output_markdown_path: Path | str | None = None,
) -> tuple[Path | None, Path | None]:
    """Atomically write JSON and/or Markdown evaluation reports to disk."""
    written_json: Path | None = None
    written_markdown: Path | None = None

    if output_json_path is not None:
        written_json = Path(output_json_path).resolve()
        write_json_atomic(written_json, report.to_dict())

    if output_markdown_path is not None:
        written_markdown = Path(output_markdown_path).resolve()
        write_text_atomic(written_markdown, render_markdown_report(report))

    return written_json, written_markdown


def build_arg_parser() -> argparse.ArgumentParser:
    """Build the CLI argument parser for offline pipeline evaluation."""
    parser = argparse.ArgumentParser(
        description=(
            "Évalue hors-ligne le pipeline IA ONNX sur un manifeste de vérité terrain."
        ),
    )
    parser.add_argument(
        "--manifest",
        type=Path,
        required=True,
        help="Chemin du manifeste JSON de vérité terrain.",
    )
    parser.add_argument(
        "--images-root",
        type=Path,
        default=None,
        help="Répertoire racine autorisé pour résoudre image_path (défaut : dossier du manifeste).",
    )
    parser.add_argument(
        "--models-dir",
        type=Path,
        default=DEFAULT_MODELS_DIR,
        help="Répertoire contenant les modèles ONNX et labels JSON.",
    )
    parser.add_argument(
        "--output-json",
        type=Path,
        default=None,
        help="Chemin de sortie pour le rapport JSON.",
    )
    parser.add_argument(
        "--output-md",
        type=Path,
        default=None,
        help="Chemin de sortie pour le rapport Markdown.",
    )
    parser.add_argument(
        "--iou-threshold",
        type=float,
        default=DEFAULT_IOU_THRESHOLD,
        help="Seuil IoU pour la détection (défaut : 0.50).",
    )
    parser.add_argument(
        "--vehicle-conf",
        type=float,
        default=DEFAULT_VEHICLE_CONF_THRESHOLD,
        help="Seuil de confiance détection véhicule (défaut : 0.35).",
    )
    parser.add_argument(
        "--plate-conf",
        type=float,
        default=DEFAULT_PLATE_CONF_THRESHOLD,
        help="Seuil de confiance détection plaque (défaut : 0.35).",
    )
    parser.add_argument(
        "--classifier-conf",
        type=float,
        default=DEFAULT_CLASSIFIER_CONF_THRESHOLD,
        help="Seuil de confiance classifieur marque/modèle (défaut : 0.60).",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point for offline pipeline evaluation."""
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    try:
        detector = YoloOnnxDetector(
            models_dir=args.models_dir,
            vehicle_conf_threshold=args.vehicle_conf,
            plate_conf_threshold=args.plate_conf,
        )
        color_estimator = ColorEstimator()
        vehicle_classifier = VehicleClassifier(
            models_dir=args.models_dir,
            conf_threshold=args.classifier_conf,
        )
        ocr_engine = RapidOcrEngine()
        pipeline = InferencePipeline(
            detector=detector,
            color_estimator=color_estimator,
            vehicle_classifier=vehicle_classifier,
            ocr_engine=ocr_engine,
        )
        report = evaluate_ground_truth_manifest(
            manifest_path=args.manifest,
            pipeline=pipeline,
            images_root=args.images_root,
            iou_threshold=args.iou_threshold,
        )
        export_evaluation_reports(
            report,
            output_json_path=args.output_json,
            output_markdown_path=args.output_md,
        )
    except (TrainingSecurityError, TrainingConfigError, ValueError) as exc:
        print(f"Erreur d'évaluation : {exc}", file=sys.stderr)
        return 1

    print(render_markdown_report(report))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
