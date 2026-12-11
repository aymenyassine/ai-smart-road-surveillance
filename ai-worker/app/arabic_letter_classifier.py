"""ONNX classifier dedicated to isolated Moroccan license plate Arabic letters."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Callable, Mapping, Sequence
import unicodedata

from app.onnx_runtime import create_onnx_session
from app.vehicle_classifier import PROBABILITY_SUM_TOLERANCE, softmax, to_probabilities

logger = logging.getLogger(__name__)

MOROCCAN_ARABIC_LETTERS = "أبتثجحخدذرزسشصضطظعغفقكلمنهوي"
CIVIL_MOROCCAN_PLATE_LETTERS: frozenset[str] = frozenset("أبتجحدرسصطعفقكلمنهوي")
DEFAULT_LETTER_MODEL_FILENAME = "arabic_letter_classifier.onnx"
DEFAULT_LETTER_LABELS_FILENAME = "arabic_letter_classifier_labels.json"
DEFAULT_LETTER_INPUT_SIZE = 64
DEFAULT_LETTER_CONF_THRESHOLD = 0.60
PAD_RATIO = 0.12
MIN_PAD_PX = 2
PIXEL_SCALE_MAX = 255.0
DEFAULT_BACKGROUND_RGB: tuple[int, int, int] = (255, 255, 255)
BORDER_BACKGROUND_PERCENTILE = 0.80


def _normalize_arabic_label(entry: object) -> str | None:
    if not isinstance(entry, str):
        return None
    cleaned = unicodedata.normalize("NFC", entry).strip()
    if len(cleaned) != 1 or cleaned not in MOROCCAN_ARABIC_LETTERS:
        return None
    return cleaned


def _parse_labels_list(raw: list[object]) -> dict[int, str]:
    labels: dict[int, str] = {}
    for idx, entry in enumerate(raw):
        letter = _normalize_arabic_label(entry)
        if letter is not None:
            labels[idx] = letter
    return labels


def _parse_labels_dict(raw: dict[object, object]) -> dict[int, str]:
    labels: dict[int, str] = {}
    for key, entry in raw.items():
        if isinstance(key, bool):
            continue
        try:
            idx = int(key)
        except (TypeError, ValueError):
            continue
        letter = _normalize_arabic_label(entry)
        if idx >= 0 and letter is not None:
            labels[idx] = letter
    return labels


def load_letter_labels(labels_path: Path | str) -> dict[int, str]:
    """Load class index -> Arabic letter mapping from a JSON list or object."""
    path = Path(labels_path)
    if not path.is_file():
        return {}

    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError, ValueError):
        return {}

    if isinstance(raw, list):
        return _parse_labels_list(raw)
    if isinstance(raw, dict):
        return _parse_labels_dict(raw)
    return {}


def _normalize_allowed_scores(
    scores: Sequence[float],
    allowed_indices: list[int],
) -> list[tuple[int, float]]:
    """Normalize scores restricted to allowed_indices for both logits and probabilities."""
    values = [float(value) for value in scores]
    is_prob_dist = (
        all(0.0 <= val <= 1.0 for val in values)
        and abs(sum(values) - 1.0) <= PROBABILITY_SUM_TOLERANCE
    )
    allowed_values = [values[idx] for idx in allowed_indices]
    if not is_prob_dist:
        return list(zip(allowed_indices, softmax(allowed_values)))

    total = sum(allowed_values)
    if total <= 0.0:
        return []
    return [(idx, val / total) for idx, val in zip(allowed_indices, allowed_values)]


def select_arabic_letter(
    scores: Sequence[float],
    labels: Mapping[int, str],
    conf_threshold: float = DEFAULT_LETTER_CONF_THRESHOLD,
) -> tuple[str, float] | None:
    """Return the top civil Moroccan (letter, confidence) when probability meets threshold."""
    if not scores or not labels:
        return None

    has_non_civil = any(
        letter not in CIVIL_MOROCCAN_PLATE_LETTERS for letter in labels.values()
    )
    if has_non_civil:
        allowed = [
            idx
            for idx in range(len(scores))
            if idx in labels and labels[idx] in CIVIL_MOROCCAN_PLATE_LETTERS
        ]
        if not allowed:
            return None
        candidates = _normalize_allowed_scores(scores, allowed)
    else:
        candidates = list(enumerate(to_probabilities(scores)))

    if not candidates:
        return None

    best_idx, best_prob = max(candidates, key=lambda item: item[1])
    if best_prob < conf_threshold or best_idx not in labels:
        return None

    return labels[best_idx], round(best_prob, 4)


def _estimate_border_background_rgb(rgb_image: object) -> tuple[int, int, int]:
    """Estimate local plate background RGB from the crop border pixels."""
    width, height = rgb_image.size
    if width <= 0 or height <= 0:
        return DEFAULT_BACKGROUND_RGB

    pixels = list(rgb_image.getdata())
    border_pixels = [
        pixels[row * width + col]
        for row in range(height)
        for col in range(width)
        if row in (0, height - 1) or col in (0, width - 1)
    ]
    if not border_pixels:
        return DEFAULT_BACKGROUND_RGB

    target_idx = int((len(border_pixels) - 1) * BORDER_BACKGROUND_PERCENTILE)
    channels = [
        sorted(pixel[ch] for pixel in border_pixels)[target_idx]
        for ch in range(3)
    ]
    return (channels[0], channels[1], channels[2])


def _pad_to_square(image: object) -> object:
    from PIL import Image

    rgb = image.convert("RGB")
    width, height = rgb.size
    side = max(width, height)
    pad = max(MIN_PAD_PX, int(round(side * PAD_RATIO)))
    canvas_side = side + 2 * pad
    background_rgb = _estimate_border_background_rgb(rgb)
    canvas = Image.new("RGB", (canvas_side, canvas_side), background_rgb)
    offset_x = (canvas_side - width) // 2
    offset_y = (canvas_side - height) // 2
    canvas.paste(rgb, (offset_x, offset_y))
    return canvas


def _preprocess_letter_crop(letter_image: object, input_size: int) -> object | None:
    """Square-pad with local background color, bicubic resize, and scale to [0, 1] NCHW."""
    try:
        import numpy as np
        from PIL import Image
    except ImportError:
        logger.warning("numpy or Pillow unavailable; cannot preprocess Arabic letter crop.")
        return None

    if hasattr(letter_image, "convert") and hasattr(letter_image, "size"):
        pil_image = letter_image
    else:
        arr = np.asarray(letter_image)
        if arr.size == 0 or arr.ndim < 2:
            return None
        pil_image = Image.fromarray(arr.astype(np.uint8))

    square = _pad_to_square(pil_image)
    resampling = getattr(Image, "Resampling", Image)
    resized = square.resize((input_size, input_size), resampling.BICUBIC)
    rgb_array = np.asarray(resized, dtype=np.float32) / PIXEL_SCALE_MAX
    chw = np.transpose(rgb_array, (2, 0, 1))
    return np.ascontiguousarray(chw[None, ...], dtype=np.float32)


def _extract_scores(raw_output: object) -> list[float]:
    if raw_output is None:
        return []
    candidate = raw_output
    if hasattr(candidate, "tolist"):
        candidate = candidate.tolist()
    while (
        isinstance(candidate, (list, tuple))
        and len(candidate) == 1
        and isinstance(candidate[0], (list, tuple))
    ):
        candidate = candidate[0]
    if not isinstance(candidate, (list, tuple)):
        return []
    try:
        return [float(value) for value in candidate]
    except (TypeError, ValueError):
        return []


def resolve_confined_model_path(models_dir: Path, filename: str) -> Path | None:
    """Resolve filename strictly inside models_dir, blocking traversal and NUL bytes."""
    if not filename or "\x00" in filename or "/" in filename or "\\" in filename or ".." in filename:
        return None
    try:
        root = models_dir.resolve()
        candidate = (root / filename).resolve()
    except (OSError, ValueError):
        return None
    if root not in candidate.parents:
        return None
    return candidate


class ArabicLetterClassifier:
    """ONNX classifier for isolated Moroccan license plate Arabic letters."""

    def __init__(
        self,
        models_dir: Path | str,
        model_filename: str = DEFAULT_LETTER_MODEL_FILENAME,
        labels_filename: str = DEFAULT_LETTER_LABELS_FILENAME,
        conf_threshold: float = DEFAULT_LETTER_CONF_THRESHOLD,
        input_size: int = DEFAULT_LETTER_INPUT_SIZE,
        session_runner: Callable[[object], Sequence[float]] | None = None,
        labels: Mapping[int, str] | None = None,
    ) -> None:
        self._models_dir = Path(models_dir)
        self._model_filename = model_filename
        self._labels_filename = labels_filename
        self._conf_threshold = conf_threshold
        self._input_size = input_size
        self._session: object | None = None
        self._session_runner = session_runner
        self._labels: dict[int, str] = dict(labels) if labels is not None else {}

        if session_runner is None:
            self._load_artifacts()

    def _load_artifacts(self) -> None:
        model_path = resolve_confined_model_path(self._models_dir, self._model_filename)
        labels_path = resolve_confined_model_path(self._models_dir, self._labels_filename)
        if model_path is None or labels_path is None:
            logger.warning("Invalid Arabic letter classifier artifact path.")
            return
        if not model_path.is_file() or not labels_path.is_file():
            logger.info(
                "Arabic letter classifier artifacts absent (%s); fallback active.",
                self._model_filename,
            )
            return

        loaded_labels = load_letter_labels(labels_path)
        if not loaded_labels:
            logger.warning("Arabic letter labels file is empty or invalid: %s", labels_path.name)
            return

        try:
            session = create_onnx_session(model_path)
        except Exception as exc:
            logger.warning("Arabic letter ONNX session initialization failed: %s", exc)
            return

        self._labels = loaded_labels
        self._session = session
        self._input_size = self._resolve_input_size(session, self._input_size)

    @staticmethod
    def _resolve_input_size(session: object, default_size: int) -> int:
        try:
            inputs = session.get_inputs()
        except (AttributeError, RuntimeError, TypeError) as exc:
            logger.debug("Could not inspect ONNX input shape; using default %d: %s", default_size, exc)
            return default_size

        if not inputs or len(inputs[0].shape) < 4:
            return default_size
        dim = inputs[0].shape[2]
        return dim if isinstance(dim, int) and dim > 0 else default_size

    @property
    def is_loaded(self) -> bool:
        return bool(self._labels) and (
            self._session is not None or self._session_runner is not None
        )

    def classify(self, letter_image: object) -> tuple[str, float] | None:
        """Predict the Arabic letter and confidence for a single letter crop."""
        if not self.is_loaded or letter_image is None:
            return None

        if self._session_runner is not None:
            try:
                scores = self._session_runner(letter_image)
            except Exception as exc:
                logger.warning("Arabic letter runner failed: %s", exc)
                return None
            return select_arabic_letter(scores, self._labels, self._conf_threshold)

        tensor = _preprocess_letter_crop(letter_image, self._input_size)
        if tensor is None:
            return None

        try:
            input_name = self._session.get_inputs()[0].name
            outputs = self._session.run(None, {input_name: tensor})
        except Exception as exc:
            logger.warning("Arabic letter ONNX inference failed: %s", exc)
            return None

        if not outputs:
            return None
        return select_arabic_letter(_extract_scores(outputs[0]), self._labels, self._conf_threshold)
