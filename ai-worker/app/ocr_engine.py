"""Standalone RapidOCR engine and license plate normalization utilities."""

from __future__ import annotations

import logging
import math
import re
from threading import local
import unicodedata
from typing import TYPE_CHECKING, Callable

from app.models import OcrPrediction
from app.onnx_runtime import CUDA_PROVIDER

if TYPE_CHECKING:
    import numpy as np
    from numpy.typing import NDArray

logger = logging.getLogger(__name__)

MAX_PLATE_LENGTH = 32

_ARABIC_DIGITS_TRANSLATION = str.maketrans(
    "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹│¦–—",
    "01234567890123456789||--",
)
_MOROCCAN_ARABIC_LETTERS = "أبتثجحخدذرزسشصضطظعغفقكلمنهوي"
_ALLOWED_PLATE_CHARS_PATTERN = re.compile(
    rf"[^A-Z0-9|\-\s{_MOROCCAN_ARABIC_LETTERS}]"
)
_MOROCCAN_PLATE_PATTERN = re.compile(
    rf"^(\d{{1,6}})[\s|\-]*([{_MOROCCAN_ARABIC_LETTERS}])[\s|\-]*(\d{{1,2}})$"
)
_MULTI_SEPARATOR_PATTERN = re.compile(r"([|\-])\1+")
_WHITESPACE_PATTERN = re.compile(r"\s+")


def normalize_plate(raw_text: str | None) -> str | None:
    """Normalize Moroccan and synthetic license plates into canonical form."""
    if raw_text is None or not isinstance(raw_text, str):
        return None

    normalized = unicodedata.normalize("NFC", raw_text)
    normalized = normalized.translate(_ARABIC_DIGITS_TRANSLATION)
    normalized = normalized.strip().upper()
    cleaned = _ALLOWED_PLATE_CHARS_PATTERN.sub(" ", normalized).strip()
    if not cleaned:
        return None

    moroccan_match = _MOROCCAN_PLATE_PATTERN.match(cleaned)
    if moroccan_match is not None:
        serial, letter, region = moroccan_match.groups()
        result = f"{serial}|{letter}|{region}"
        return result[:MAX_PLATE_LENGTH] if result else None

    compact = _WHITESPACE_PATTERN.sub("", cleaned)
    compact = _MULTI_SEPARATOR_PATTERN.sub(r"\1", compact)
    compact = compact.strip("|-")
    if not compact:
        return None

    if len(compact) > MAX_PLATE_LENGTH:
        compact = compact[:MAX_PLATE_LENGTH].rstrip("|-")
    return compact or None


def clamp_confidence(value: float | None) -> float | None:
    """Clamp an OCR confidence score to [0.0, 1.0], scaling percentages in (1, 100]."""
    if value is None or isinstance(value, bool):
        return None

    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return None

    if not math.isfinite(numeric):
        return None

    if 1.0 < numeric <= 100.0:
        numeric /= 100.0

    clamped = max(0.0, min(1.0, numeric))
    return round(clamped, 4)


def _extract_candidate(item: object) -> tuple[str | None, float | None]:
    if not isinstance(item, (list, tuple)):
        return None, None
    if len(item) >= 3:
        raw_text, raw_score = item[1], item[2]
    elif len(item) == 2:
        raw_text, raw_score = item[0], item[1]
    else:
        return None, None

    plate = normalize_plate(raw_text if isinstance(raw_text, str) else None)
    if plate is None:
        return None, None
    return plate, clamp_confidence(raw_score)


def parse_rapidocr_result(result: object) -> OcrPrediction:
    """Extract the highest-confidence normalized plate from a RapidOCR output."""
    if not isinstance(result, (list, tuple)) or not result:
        return OcrPrediction(matricule_lu=None, confidence=None)

    items = result[0]
    if not isinstance(items, (list, tuple)) or not items:
        return OcrPrediction(matricule_lu=None, confidence=None)

    best_plate: str | None = None
    best_conf: float | None = None
    best_rank = -1.0

    for item in items:
        plate, conf = _extract_candidate(item)
        if plate is None:
            continue
        rank = conf if conf is not None else -0.5
        if best_plate is None or rank > best_rank:
            best_plate = plate
            best_conf = conf
            best_rank = rank

    return OcrPrediction(matricule_lu=best_plate, confidence=best_conf)


class RapidOcrEngine:
    """Lazy-loaded RapidOCR wrapper reading license plate crops."""

    def __init__(self, recognizer: Callable[[object], object] | None = None) -> None:
        self._recognizer = recognizer
        self._thread_state = local()

    def _get_recognizer(self) -> Callable[[object], object] | None:
        if self._recognizer is not None:
            return self._recognizer
        if not hasattr(self._thread_state, "recognizer"):
            self._thread_state.recognizer = self._build_recognizer()
        return self._thread_state.recognizer

    @staticmethod
    def _build_recognizer() -> Callable[[object], object] | None:
        try:
            from onnxruntime import get_available_providers
            from rapidocr_onnxruntime import RapidOCR

            if CUDA_PROVIDER in get_available_providers():
                try:
                    return RapidOCR(
                        det_use_cuda=True, cls_use_cuda=True, rec_use_cuda=True
                    )
                except Exception as exc:
                    logger.warning("RapidOCR CUDA initialization failed; trying CPU: %s", exc)
            return RapidOCR()
        except Exception as exc:
            logger.warning("RapidOCR initialization failed: %s", exc)
            return None

    def recognize_regions(
        self, crops: list[NDArray[np.uint8]]
    ) -> tuple[list[tuple[str, float]], float]:
        """Read pre-segmented crops with the existing recognition model."""
        recognizer = self._get_recognizer()
        recognize_text = getattr(recognizer, "text_rec", None)
        if not callable(recognize_text):
            return [], 0.0
        return recognize_text(crops)

    def read_plate(self, plate_image: object) -> OcrPrediction:
        if plate_image is None:
            return OcrPrediction(matricule_lu=None, confidence=None)

        recognizer = self._get_recognizer()
        if recognizer is None:
            return OcrPrediction(matricule_lu=None, confidence=None)

        try:
            raw_result = recognizer(plate_image)
        except Exception as exc:
            logger.warning("RapidOCR inference failed: %s", exc)
            return OcrPrediction(matricule_lu=None, confidence=None)

        return parse_rapidocr_result(raw_result)
