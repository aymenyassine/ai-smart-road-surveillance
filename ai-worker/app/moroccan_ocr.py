"""Structured Moroccan license plate OCR with dynamic separator segmentation."""

from __future__ import annotations

import logging
from pathlib import Path
from threading import local
from typing import Protocol, Sequence
import unicodedata

from PIL import Image, ImageEnhance, ImageFilter

from app.models import OcrPrediction
from app.ocr_engine import clamp_confidence, normalize_plate
from app.onnx_runtime import CUDA_PROVIDER

logger = logging.getLogger(__name__)

ARABIC_REC_IMG_SHAPE = [3, 48, 320]
LETTER_FALLBACK_WINDOWS = ((0.60, 0.78), (0.59, 0.80), (0.62, 0.78))
VERTICAL_BAND_TOP = 0.15
VERTICAL_BAND_BOTTOM = 0.85
LOW_BRIGHTNESS_PERCENTILE = 0.25
HIGH_BRIGHTNESS_PERCENTILE = 0.85
MIN_CONTRAST_RANGE = 15.0
THRESHOLD_MIDPOINT = 0.5
RIGHT_BAR_SEARCH_START = 0.71
RIGHT_BAR_SEARCH_END = 0.88
RIGHT_BAR_FALLBACK_RATIO = 0.78
LEFT_BAR_SEARCH_START = 0.46
LEFT_BAR_SEARCH_END = 0.64
MIN_LETTER_COMPARTMENT_RATIO = 0.18
MIN_LETTER_COMPARTMENT_PX = 10
DEFAULT_LETTER_COMPARTMENT_RATIO = 0.23
BAR_MIN_DARK_RATIO = 0.70
SERIAL_BAR_CLEARANCE_PX = 1
LETTER_BAR_CLEARANCE_PX = 2
REGION_BAR_CLEARANCE_PX = 2
MIN_SEGMENTATION_WIDTH = 3
MIN_PLATE_WIDTH = 24
MIN_PLATE_HEIGHT = 8
SMALL_PLATE_MIN_WIDTH = 200
SMALL_PLATE_MIN_HEIGHT = 55
SMALL_PLATE_TARGET_WIDTH = 300
SMALL_PLATE_TARGET_HEIGHT = 80
SMALL_PLATE_MAX_SCALE = 3.0
SMALL_PLATE_UNSHARP_RADIUS = 1.0
SMALL_PLATE_UNSHARP_PERCENT = 110
SMALL_PLATE_UNSHARP_THRESHOLD = 3
FALLBACK_UPSCALE_TARGET_WIDTH = 360
FALLBACK_UPSCALE_TARGET_HEIGHT = 100
FALLBACK_UPSCALE_MAX_SCALE = 4.0
FALLBACK_CONTRAST_FACTOR = 1.35
FALLBACK_UNSHARP_RADIUS = 1.2
FALLBACK_UNSHARP_PERCENT = 140
FALLBACK_UNSHARP_THRESHOLD = 3
INSET_Y_START = 0.09
INSET_Y_END = 0.91
INSET_COMPARTMENTS = ((0.02, 0.55), (0.60, 0.78), (0.82, 0.99))
MAX_SERIAL_DIGITS = 5
MAX_REGION_DIGITS = 2
MIN_DIGIT_CONFIDENCE = 0.60
MIN_LETTER_CONFIDENCE = 0.50
MIN_LETTER_VOTES = 2
LETTER_MAX_TOP_BORDER_PX = 3
LETTER_MAX_BOTTOM_BORDER_PX = 2
LETTER_BORDER_DARK_RATIO = 0.30
UNCERTAIN = OcrPrediction(matricule_lu=None, confidence=None)


class CropRecognizer(Protocol):
    """Call interface shared by local RapidOCR text recognizers."""

    def __call__(
        self, crops: list[object], /
    ) -> tuple[list[tuple[str, float]], float]: ...


class ArabicLetterClassifierPort(Protocol):
    """Port interface for the dedicated ONNX Arabic plate letter classifier."""

    @property
    def is_loaded(self) -> bool: ...

    def classify(self, letter_image: object) -> tuple[str, float] | None: ...


def _build_arabic_recognizer(path: Path) -> CropRecognizer:
    from onnxruntime import get_available_providers
    from rapidocr_onnxruntime.ch_ppocr_rec import TextRecognizer

    settings = {
        "model_path": str(path),
        "rec_img_shape": list(ARABIC_REC_IMG_SHAPE),
        "rec_batch_num": len(LETTER_FALLBACK_WINDOWS),
    }
    if CUDA_PROVIDER in get_available_providers():
        try:
            return TextRecognizer({**settings, "use_cuda": True})
        except Exception as exc:
            logger.warning("Arabic OCR CUDA initialization failed; trying CPU: %s", exc)

    return TextRecognizer({**settings, "use_cuda": False})


def _percentile(sorted_values: list[int], ratio: float) -> float:
    if not sorted_values:
        return 0.0
    pos = (len(sorted_values) - 1) * ratio
    low = int(pos)
    high = min(len(sorted_values) - 1, low + 1)
    frac = pos - low
    return sorted_values[low] * (1.0 - frac) + sorted_values[high] * frac


def _fallback_left_bar(right_idx: int, width: int) -> int:
    return max(1, int(round(right_idx - width * DEFAULT_LETTER_COMPARTMENT_RATIO)))


def _compute_column_dark_ratios(plate: Image.Image) -> list[float] | None:
    gray_img = plate.convert("L")
    width, height = gray_img.size
    y1 = max(0, int(round(height * VERTICAL_BAND_TOP)))
    y2 = min(height, max(y1 + 1, int(round(height * VERTICAL_BAND_BOTTOM))))
    band_height = y2 - y1

    raw_pixels = list(gray_img.crop((0, y1, width, y2)).getdata())
    sorted_pixels = sorted(raw_pixels)
    low_p = _percentile(sorted_pixels, LOW_BRIGHTNESS_PERCENTILE)
    high_p = _percentile(sorted_pixels, HIGH_BRIGHTNESS_PERCENTILE)
    if high_p - low_p < MIN_CONTRAST_RANGE:
        return None

    threshold = (low_p + high_p) * THRESHOLD_MIDPOINT
    return [
        sum(1 for row in range(band_height) if raw_pixels[row * width + col] < threshold)
        / band_height
        for col in range(width)
    ]


def find_separator_columns(plate: Image.Image) -> tuple[int, int]:
    """Locate the left and right vertical separator bars (|) on a Moroccan plate."""
    width = plate.size[0]
    fallback_right = max(1, int(round(width * RIGHT_BAR_FALLBACK_RATIO)))
    dark_ratio = _compute_column_dark_ratios(plate)
    if dark_ratio is None or width < MIN_SEGMENTATION_WIDTH:
        return _fallback_left_bar(fallback_right, width), fallback_right

    r_start = int(width * RIGHT_BAR_SEARCH_START)
    r_end = max(r_start + 1, int(width * RIGHT_BAR_SEARCH_END))
    right_idx = max(range(r_start, min(width, r_end)), key=dark_ratio.__getitem__)
    if dark_ratio[right_idx] < BAR_MIN_DARK_RATIO:
        right_idx = fallback_right

    l_start = int(width * LEFT_BAR_SEARCH_START)
    min_gap = max(MIN_LETTER_COMPARTMENT_PX, int(width * MIN_LETTER_COMPARTMENT_RATIO))
    l_end = min(int(width * LEFT_BAR_SEARCH_END), right_idx - min_gap)
    if l_end <= l_start:
        return _fallback_left_bar(right_idx, width), right_idx

    left_idx = max(range(l_start, l_end), key=dark_ratio.__getitem__)
    if dark_ratio[left_idx] < BAR_MIN_DARK_RATIO:
        return _fallback_left_bar(right_idx, width), right_idx
    return left_idx, right_idx


def _to_crop_array(crop: Image.Image) -> object:
    try:
        import numpy as np

        return np.asarray(crop)
    except ImportError:
        return crop


def _row_is_dark_border(
    pixels: list[int], width: int, row: int, threshold: float
) -> bool:
    start = row * width
    dark_count = sum(1 for val in pixels[start : start + width] if val < threshold)
    return (dark_count / width) >= LETTER_BORDER_DARK_RATIO


def _trim_frame_border_rows(letter_crop: Image.Image) -> Image.Image:
    """Trim dark plate-frame border rows stuck at the very top (<=3px) or bottom (<=2px)."""
    width, height = letter_crop.size
    if width < 1 or height <= LETTER_MAX_TOP_BORDER_PX + LETTER_MAX_BOTTOM_BORDER_PX:
        return letter_crop

    pixels = list(letter_crop.convert("L").getdata())
    sorted_pixels = sorted(pixels)
    low_p = _percentile(sorted_pixels, LOW_BRIGHTNESS_PERCENTILE)
    high_p = _percentile(sorted_pixels, HIGH_BRIGHTNESS_PERCENTILE)
    if high_p - low_p < MIN_CONTRAST_RANGE:
        return letter_crop

    threshold = (low_p + high_p) * THRESHOLD_MIDPOINT
    top = 0
    while top < LETTER_MAX_TOP_BORDER_PX and _row_is_dark_border(pixels, width, top, threshold):
        top += 1

    bottom = height
    min_bottom = max(top + 1, height - LETTER_MAX_BOTTOM_BORDER_PX)
    while bottom > min_bottom and _row_is_dark_border(pixels, width, bottom - 1, threshold):
        bottom -= 1

    if top == 0 and bottom == height:
        return letter_crop
    return letter_crop.crop((0, top, width, bottom))


def segment_moroccan_plate(
    plate: Image.Image,
) -> tuple[Image.Image, Image.Image, Image.Image]:
    """Split a Moroccan plate into (serial, Arabic letter, region) crops without clipping."""
    width, height = plate.size
    if width < MIN_SEGMENTATION_WIDTH or height < 1:
        safe_box = (0, 0, max(1, width), max(1, height))
        crop = plate.crop(safe_box)
        return crop, crop, crop

    left_bar, right_bar = find_separator_columns(plate)
    serial_right = max(1, left_bar - SERIAL_BAR_CLEARANCE_PX)
    letter_left = max(0, min(width - 2, left_bar + LETTER_BAR_CLEARANCE_PX))
    letter_right = min(width - 1, max(letter_left + 1, right_bar - LETTER_BAR_CLEARANCE_PX))
    region_left = max(0, min(width - 1, max(letter_right + 1, right_bar + REGION_BAR_CLEARANCE_PX)))

    letter_crop = _trim_frame_border_rows(plate.crop((letter_left, 0, letter_right, height)))
    return (
        plate.crop((0, 0, serial_right, height)),
        letter_crop,
        plate.crop((region_left, 0, width, height)),
    )


def _fallback_letter_crops(plate: Image.Image) -> list[object]:
    width, height = plate.size
    return [
        _to_crop_array(plate.crop((round(width * left), 0, round(width * right), height)))
        for left, right in LETTER_FALLBACK_WINDOWS
    ]


def _read_digit_group(
    result: tuple[str, float], max_length: int
) -> tuple[str, float] | None:
    raw_text, raw_confidence = result
    text = unicodedata.normalize("NFKC", raw_text).strip()
    confidence = clamp_confidence(raw_confidence)
    if (
        not 1 <= len(text) <= max_length
        or not text.isdecimal()
        or confidence is None
        or confidence < MIN_DIGIT_CONFIDENCE
    ):
        return None
    return "".join(str(unicodedata.decimal(char)) for char in text), confidence


def _read_arabic_letter_from_ocr(
    results: Sequence[tuple[str, float]],
) -> tuple[str, float] | None:
    votes: dict[str, list[float]] = {}
    for raw_text, raw_confidence in results:
        letter = "".join(
            char
            for char in unicodedata.normalize("NFKC", raw_text)
            if char != "ـ"
            and not char.isspace()
            and unicodedata.category(char) not in ("Cf", "Mn")
        )
        confidence = clamp_confidence(raw_confidence)
        if (
            len(letter) == 1
            and unicodedata.name(letter, "").startswith("ARABIC LETTER ")
            and confidence is not None
            and confidence >= MIN_LETTER_CONFIDENCE
        ):
            votes.setdefault(letter, []).append(confidence)

    if len(votes) != 1:
        return None
    letter, scores = next(iter(votes.items()))
    return (letter, max(scores)) if len(scores) >= MIN_LETTER_VOTES else None


def _upscale_and_sharpen(
    image: Image.Image,
    *,
    target_width: int,
    target_height: int,
    max_scale: float,
    radius: float,
    percent: int,
    threshold: int,
    contrast: float | None = None,
    fill_ratio: bool = False,
) -> Image.Image:
    """Upscale a plate crop with LANCZOS and apply optional contrast and UnsharpMask."""
    ratios = (target_width / image.width, target_height / image.height)
    scale = min(max_scale, max(ratios) if fill_ratio else min(ratios))
    size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
    enlarged = image.resize(size, Image.Resampling.LANCZOS)
    if contrast is not None:
        enlarged = ImageEnhance.Contrast(enlarged).enhance(contrast)
    return enlarged.filter(
        ImageFilter.UnsharpMask(radius=radius, percent=percent, threshold=threshold)
    )


def _prepare_plate_for_ocr(original: Image.Image) -> Image.Image:
    """Upscale small plate crops before segmentation so the letter classifier sees readable glyphs."""
    if original.width >= SMALL_PLATE_MIN_WIDTH and original.height >= SMALL_PLATE_MIN_HEIGHT:
        return original
    return _upscale_and_sharpen(
        original,
        target_width=SMALL_PLATE_TARGET_WIDTH,
        target_height=SMALL_PLATE_TARGET_HEIGHT,
        max_scale=SMALL_PLATE_MAX_SCALE,
        radius=SMALL_PLATE_UNSHARP_RADIUS,
        percent=SMALL_PLATE_UNSHARP_PERCENT,
        threshold=SMALL_PLATE_UNSHARP_THRESHOLD,
        fill_ratio=True,
    )


class MoroccanPlateOcr:
    """Recognize Moroccan plate serial, Arabic letter and region from plate pixels."""

    def __init__(
        self,
        arabic_model_path: Path | None,
        recognize_digits: CropRecognizer,
        letter_classifier: ArabicLetterClassifierPort | None = None,
    ) -> None:
        self._arabic_model_path = arabic_model_path
        self._recognize_digits = recognize_digits
        self._letter_classifier = letter_classifier
        self._thread_state = local()

    @property
    def dedicated_letter_classifier_loaded(self) -> bool:
        return bool(self._letter_classifier is not None and self._letter_classifier.is_loaded)

    def _get_arabic_recognizer(self) -> CropRecognizer | None:
        if not hasattr(self._thread_state, "recognizer"):
            self._thread_state.recognizer = self._load_arabic_recognizer()
        return self._thread_state.recognizer

    def _load_arabic_recognizer(self) -> CropRecognizer | None:
        if self._arabic_model_path is None or not self._arabic_model_path.is_file():
            logger.warning("Fallback Arabic OCR model is missing.")
            return None
        try:
            return _build_arabic_recognizer(self._arabic_model_path)
        except Exception as exc:
            logger.warning("Arabic OCR initialization failed: %s", exc)
            return None

    def _classify_letter(
        self, plate: Image.Image, letter_crop: Image.Image
    ) -> tuple[str, float] | None:
        if self.dedicated_letter_classifier_loaded and self._letter_classifier is not None:
            return self._letter_classifier.classify(letter_crop)

        recognize_arabic = self._get_arabic_recognizer()
        if recognize_arabic is None:
            return None
        letters, _ = recognize_arabic(_fallback_letter_crops(plate))
        if len(letters) != len(LETTER_FALLBACK_WINDOWS):
            return None
        return _read_arabic_letter_from_ocr(letters)

    def _read_compartments(
        self, plate: Image.Image, *, inset: bool = False
    ) -> tuple[tuple[str, float], tuple[str, float], tuple[str, float]] | None:
        if inset:
            # Inside the printed face, exclude the frame and both divider
            # strokes. In particular, a divider can look like a digit "1".
            width, height = plate.size
            serial_crop, letter_crop, region_crop = [
                plate.crop((
                    round(width * left),
                    round(height * INSET_Y_START),
                    round(width * right),
                    round(height * INSET_Y_END),
                ))
                for left, right in INSET_COMPARTMENTS
            ]
        else:
            serial_crop, letter_crop, region_crop = segment_moroccan_plate(plate)
        digits, _ = self._recognize_digits(
            [_to_crop_array(serial_crop), _to_crop_array(region_crop)]
        )
        if len(digits) != 2:
            return None
        serial = _read_digit_group(digits[0], max_length=MAX_SERIAL_DIGITS)
        region = _read_digit_group(digits[1], max_length=MAX_REGION_DIGITS)
        if serial is None or region is None:
            return None
        series = self._classify_letter(plate, letter_crop)
        return (serial, series, region) if series is not None else None

    def read_plate(self, plate_image: object) -> OcrPrediction:
        if (
            not isinstance(plate_image, Image.Image)
            or plate_image.width < MIN_PLATE_WIDTH
            or plate_image.height < MIN_PLATE_HEIGHT
        ):
            return UNCERTAIN

        try:
            original = plate_image.convert("RGB")
            prepared = _prepare_plate_for_ocr(original)
            parsed = self._read_compartments(prepared, inset=True)
            if parsed is None:
                parsed = self._read_compartments(prepared)
            if parsed is None:
                enhanced = _upscale_and_sharpen(
                    original,
                    target_width=FALLBACK_UPSCALE_TARGET_WIDTH,
                    target_height=FALLBACK_UPSCALE_TARGET_HEIGHT,
                    max_scale=FALLBACK_UPSCALE_MAX_SCALE,
                    contrast=FALLBACK_CONTRAST_FACTOR,
                    radius=FALLBACK_UNSHARP_RADIUS,
                    percent=FALLBACK_UNSHARP_PERCENT,
                    threshold=FALLBACK_UNSHARP_THRESHOLD,
                )
                parsed = self._read_compartments(enhanced)
        except Exception as exc:
            logger.warning("Moroccan plate OCR inference failed: %s", exc)
            return UNCERTAIN

        if parsed is None:
            return UNCERTAIN
        serial, series, region = parsed
        reading = f"{serial[0]}|{series[0]}|{region[0]}"
        if normalize_plate(reading) != reading:
            return UNCERTAIN
        return OcrPrediction(
            matricule_lu=reading,
            confidence=min(serial[1], series[1], region[1]),
        )
