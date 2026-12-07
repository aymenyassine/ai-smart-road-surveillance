"""ONNX vehicle make/model classifier with pure-stdlib post-processing."""

from __future__ import annotations

import json
import logging
import math
from pathlib import Path
from typing import Callable, Mapping, Sequence

from app.models import MakeModelPrediction

logger = logging.getLogger(__name__)

DEFAULT_CONF_THRESHOLD = 0.60
DEFAULT_INPUT_SIZE = 224
PROBABILITY_SUM_TOLERANCE = 1e-3
IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)


def _parse_label_entry(entry: object) -> tuple[str, str] | None:
    if isinstance(entry, str):
        parts = entry.split("|")
        if len(parts) != 2:
            return None
        marque, modele = parts[0].strip(), parts[1].strip()
        return (marque, modele) if marque and modele else None

    if isinstance(entry, Mapping):
        marque_raw = entry.get("marque")
        modele_raw = entry.get("modele")
        if not isinstance(marque_raw, str) or not isinstance(modele_raw, str):
            return None
        marque, modele = marque_raw.strip(), modele_raw.strip()
        return (marque, modele) if marque and modele else None

    return None


def load_classifier_labels(labels_path: Path | str) -> dict[int, tuple[str, str]]:
    """Load class index -> (marque, modele) mapping from a JSON object or list."""
    path = Path(labels_path)
    if not path.is_file():
        return {}

    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError, ValueError):
        return {}

    labels: dict[int, tuple[str, str]] = {}
    if isinstance(raw, list):
        for idx, entry in enumerate(raw):
            parsed = _parse_label_entry(entry)
            if parsed is not None:
                labels[idx] = parsed
        return labels

    if isinstance(raw, dict):
        for key, entry in raw.items():
            if isinstance(key, bool):
                continue
            try:
                idx = int(key)
            except (TypeError, ValueError):
                continue
            if idx < 0:
                continue
            parsed = _parse_label_entry(entry)
            if parsed is not None:
                labels[idx] = parsed
        return labels

    return {}


def softmax(logits: Sequence[float]) -> list[float]:
    """Compute numerically stable softmax probabilities from raw logits."""
    if not logits:
        return []

    values = [float(value) for value in logits]
    max_val = max(values)
    exps = [math.exp(value - max_val) for value in values]
    total = sum(exps)
    if total <= 0.0 or not math.isfinite(total):
        return [0.0 for _ in values]
    return [exp_val / total for exp_val in exps]


def to_probabilities(scores: Sequence[float]) -> list[float]:
    """Return scores as-is if already a probability distribution, else apply softmax."""
    if not scores:
        return []

    values = [float(value) for value in scores]
    all_in_unit_interval = all(0.0 <= value <= 1.0 for value in values)
    if all_in_unit_interval and abs(sum(values) - 1.0) <= PROBABILITY_SUM_TOLERANCE:
        return values
    return softmax(values)


def select_make_model(
    scores: Sequence[float],
    labels: Mapping[int, tuple[str, str]],
    conf_threshold: float = DEFAULT_CONF_THRESHOLD,
) -> MakeModelPrediction | None:
    """Select the top vehicle make/model prediction when confidence meets threshold."""
    if not scores or not labels:
        return None

    probabilities = to_probabilities(scores)
    if not probabilities:
        return None

    best_idx = max(range(len(probabilities)), key=probabilities.__getitem__)
    best_prob = probabilities[best_idx]
    if best_prob < conf_threshold or best_idx not in labels:
        return None

    marque, modele = labels[best_idx]
    return MakeModelPrediction(
        marque_ia=marque,
        modele_ia=modele,
        confidence=round(best_prob, 4),
    )


def _preprocess_vehicle_image(vehicle_image: object, input_size: int) -> object | None:
    """Resize to input_size x input_size, apply ImageNet normalization, return NCHW float32."""
    try:
        import numpy as np
    except ImportError:
        logger.warning("numpy is unavailable; cannot preprocess vehicle crop.")
        return None

    rgb_array = _to_resized_rgb_array(vehicle_image, input_size, np)
    if rgb_array is None:
        return None

    mean = np.array(IMAGENET_MEAN, dtype=np.float32)
    std = np.array(IMAGENET_STD, dtype=np.float32)
    normalized = (rgb_array.astype(np.float32) / 255.0 - mean) / std
    chw = np.transpose(normalized, (2, 0, 1))
    return np.ascontiguousarray(chw[None, ...], dtype=np.float32)


def _to_resized_rgb_array(vehicle_image: object, input_size: int, np: object) -> object | None:
    if hasattr(vehicle_image, "convert") and hasattr(vehicle_image, "resize"):
        resized = vehicle_image.convert("RGB").resize((input_size, input_size))
        return np.asarray(resized, dtype=np.float32)

    array = np.asarray(vehicle_image)
    if array.size == 0 or array.ndim < 2:
        return None

    try:
        import cv2

        if array.ndim == 2:
            rgb = cv2.cvtColor(array, cv2.COLOR_GRAY2RGB)
        elif array.shape[2] == 4:
            rgb = cv2.cvtColor(array, cv2.COLOR_BGRA2RGB)
        else:
            rgb = cv2.cvtColor(array, cv2.COLOR_BGR2RGB)
        return cv2.resize(rgb, (input_size, input_size), interpolation=cv2.INTER_LINEAR)
    except ImportError:
        pass

    try:
        from PIL import Image

        if array.ndim == 3 and array.shape[2] >= 3:
            rgb_source = array[:, :, 2::-1]
        else:
            rgb_source = array
        pil_img = Image.fromarray(rgb_source.astype(np.uint8)).convert("RGB")
        return np.asarray(pil_img.resize((input_size, input_size)), dtype=np.float32)
    except ImportError:
        logger.warning("Neither cv2 nor Pillow is available for vehicle crop resizing.")
        return None


def _extract_scores(outputs: object) -> Sequence[float] | None:
    if not isinstance(outputs, (list, tuple)) or not outputs:
        return None

    raw = outputs[0]
    if raw is None:
        return None
    if hasattr(raw, "tolist"):
        raw = raw.tolist()
    if isinstance(raw, (list, tuple)) and raw and isinstance(raw[0], (list, tuple)):
        raw = raw[0]
    if not isinstance(raw, (list, tuple)):
        return None
    return raw


def _resolve_confined_path(base_dir: Path, filename: str, label: str) -> Path:
    if not isinstance(filename, str) or not filename.strip():
        raise ValueError(f"{label} must be a non-empty relative path.")
    target = (base_dir / filename).resolve()
    if not target.is_relative_to(base_dir):
        raise ValueError(f"{label} escapes models_dir: {filename!r}")
    return target


class VehicleClassifier:
    """Lazy-loaded ONNX classifier predicting vehicle make and model on CPU."""

    def __init__(
        self,
        models_dir: Path | str,
        model_filename: str = "vehicle_classifier.onnx",
        labels_filename: str = "vehicle_classifier_labels.json",
        conf_threshold: float = DEFAULT_CONF_THRESHOLD,
        input_size: int = DEFAULT_INPUT_SIZE,
        session_factory: Callable[[Path], object] | None = None,
    ) -> None:
        base_dir = Path(models_dir).resolve()
        self._models_dir = base_dir
        self._model_path = _resolve_confined_path(
            base_dir, model_filename, "model_filename"
        )
        self._labels_path = _resolve_confined_path(
            base_dir, labels_filename, "labels_filename"
        )
        self._conf_threshold = conf_threshold
        self._input_size = input_size
        self._session_factory = session_factory
        self._labels: dict[int, tuple[str, str]] = load_classifier_labels(self._labels_path)
        self._session: object | None = None
        self._load_attempted = False

    def _ensure_loaded(self) -> bool:
        if self._session is not None:
            return bool(self._labels)
        if self._load_attempted:
            return False

        self._load_attempted = True
        if not self._labels or not self._model_path.is_file():
            return False

        try:
            if self._session_factory is not None:
                self._session = self._session_factory(self._model_path)
            else:
                import onnxruntime as ort

                self._session = ort.InferenceSession(
                    str(self._model_path),
                    providers=["CPUExecutionProvider"],
                )
        except Exception as exc:
            logger.warning("Vehicle classifier ONNX load failed: %s", exc)
            self._session = None
            return False

        return self._session is not None

    @property
    def is_loaded(self) -> bool:
        return self._ensure_loaded()

    def classify(self, vehicle_image: object) -> MakeModelPrediction | None:
        if vehicle_image is None or not self.is_loaded or self._session is None:
            return None

        tensor = _preprocess_vehicle_image(vehicle_image, self._input_size)
        if tensor is None:
            return None

        try:
            input_name = self._session.get_inputs()[0].name
            outputs = self._session.run(None, {input_name: tensor})
        except Exception as exc:
            logger.warning("Vehicle classifier inference failed: %s", exc)
            return None

        scores = _extract_scores(outputs)
        if scores is None:
            return None
        return select_make_model(scores, self._labels, conf_threshold=self._conf_threshold)
