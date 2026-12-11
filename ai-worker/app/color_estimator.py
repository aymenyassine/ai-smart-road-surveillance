"""Dominant vehicle body color estimation on OpenCV HSV scale (H: 0..179)."""

from __future__ import annotations

import colorsys
from collections import Counter
from collections.abc import Iterable, Sequence

from .models import VEHICLE_COLORS

BLACK_VALUE_MAX = 45
LOW_SATURATION_MAX = 55
WHITE_VALUE_MIN = 195

RED_HUE_LOW_MAX = 10
RED_HUE_HIGH_MIN = 155
ORANGE_HUE_MAX = 22
YELLOW_HUE_MAX = 36
GREEN_HUE_MAX = 89
BLUE_HUE_MIN = 90
BLUE_HUE_MAX = 135

ROI_MIN_DIMENSION = 5
ROI_X_START_RATIO = 0.20
ROI_X_END_RATIO = 0.80
ROI_Y_START_RATIO = 0.42
ROI_Y_END_RATIO = 0.72
MAX_SAMPLE_EDGE = 64

CHROMATIC_MIN_RATIO = 0.25
ACHROMATIC_COLORS: frozenset[str] = frozenset({"NOIR", "GRIS", "BLANC"})
_VALID_COLORS: frozenset[str] = frozenset(VEHICLE_COLORS)


def _clamp_channel(value: int) -> int:
    return max(0, min(255, int(value)))


def _roi_bounds(size: int, start_ratio: float, end_ratio: float) -> tuple[int, int]:
    if size < ROI_MIN_DIMENSION:
        return 0, size
    start = int(size * start_ratio)
    end = max(start + 1, int(size * end_ratio))
    return start, min(size, end)


def _classify_achromatic_pixel(value: int) -> str:
    return "BLANC" if value >= WHITE_VALUE_MIN else "GRIS"


def rgb_to_opencv_hsv(r: int, g: int, b: int) -> tuple[int, int, int]:
    """Convert RGB (0..255) to OpenCV HSV scale (H: 0..179, S: 0..255, V: 0..255)."""
    red = _clamp_channel(r) / 255.0
    green = _clamp_channel(g) / 255.0
    blue = _clamp_channel(b) / 255.0
    hue_f, sat_f, val_f = colorsys.rgb_to_hsv(red, green, blue)
    hue = int(round(hue_f * 180.0)) % 180
    saturation = max(0, min(255, int(round(sat_f * 255.0))))
    value = max(0, min(255, int(round(val_f * 255.0))))
    return hue, saturation, value


def classify_hsv_pixel(h: int, s: int, v: int) -> str:
    """Classify a single OpenCV-scale HSV pixel into one of VEHICLE_COLORS."""
    if v <= BLACK_VALUE_MAX:
        return "NOIR"
    if s <= LOW_SATURATION_MAX:
        return _classify_achromatic_pixel(v)

    hue = h % 180
    if hue <= RED_HUE_LOW_MAX or hue >= RED_HUE_HIGH_MIN:
        return "ROUGE"
    if hue <= ORANGE_HUE_MAX:
        return "ORANGE"
    if hue <= YELLOW_HUE_MAX:
        return "JAUNE"
    if hue <= GREEN_HUE_MAX:
        return "VERT"
    if BLUE_HUE_MIN <= hue <= BLUE_HUE_MAX:
        return "BLEU"
    return _classify_achromatic_pixel(v)


def estimate_dominant_color_from_hsv(
    hsv_pixels: Iterable[tuple[int, int, int]],
) -> str | None:
    """Return dominant color from OpenCV HSV pixels, prioritizing chromatic >= 25%."""
    counts: Counter[str] = Counter()
    for hue, saturation, value in hsv_pixels:
        color = classify_hsv_pixel(hue, saturation, value)
        if color in _VALID_COLORS:
            counts[color] += 1
    if not counts:
        return None

    total_pixels = sum(counts.values())
    chromatic_counts = Counter(
        {color: count for color, count in counts.items() if color not in ACHROMATIC_COLORS}
    )
    if sum(chromatic_counts.values()) / total_pixels >= CHROMATIC_MIN_RATIO:
        return chromatic_counts.most_common(1)[0][0]
    return counts.most_common(1)[0][0]


def estimate_dominant_color_from_rgb_matrix(
    rgb_matrix: Sequence[Sequence[tuple[int, int, int]]],
) -> str | None:
    """Estimate dominant body color from a 2D RGB matrix using a hood/body ROI."""
    height = len(rgb_matrix)
    if height == 0:
        return None
    width = len(rgb_matrix[0])
    if width == 0:
        return None

    y_start, y_end = _roi_bounds(height, ROI_Y_START_RATIO, ROI_Y_END_RATIO)
    x_start, x_end = _roi_bounds(width, ROI_X_START_RATIO, ROI_X_END_RATIO)

    hsv_pixels: list[tuple[int, int, int]] = []
    for row_idx in range(y_start, y_end):
        row = rgb_matrix[row_idx]
        row_end = min(x_end, len(row))
        for col_idx in range(x_start, row_end):
            r, g, b = row[col_idx]
            hsv_pixels.append(rgb_to_opencv_hsv(r, g, b))
    return estimate_dominant_color_from_hsv(hsv_pixels)


def _bgr_roi_to_hsv_fallback(roi: object) -> list[tuple[int, int, int]]:
    hsv_pixels: list[tuple[int, int, int]] = []
    for row in roi:  # type: ignore[attr-defined]
        for pixel in row:
            b, g, r = int(pixel[0]), int(pixel[1]), int(pixel[2])
            hsv_pixels.append(rgb_to_opencv_hsv(r, g, b))
    return hsv_pixels


class ColorEstimator:
    """Estimate dominant vehicle color from PIL images, BGR ndarrays or RGB matrices."""

    def estimate(self, vehicle_image: object) -> str | None:
        """Return dominant color name from VEHICLE_COLORS, or None if unavailable."""
        if vehicle_image is None:
            return None
        if self._is_pil_image(vehicle_image):
            return self._estimate_from_pil(vehicle_image)
        if getattr(vehicle_image, "ndim", None) == 3:
            return self._estimate_from_bgr_array(vehicle_image)
        if isinstance(vehicle_image, Sequence) and not isinstance(
            vehicle_image, (str, bytes, bytearray)
        ):
            return estimate_dominant_color_from_rgb_matrix(vehicle_image)  # type: ignore[arg-type]
        return None

    @staticmethod
    def _is_pil_image(image: object) -> bool:
        try:
            from PIL import Image
        except ImportError:
            return False
        return isinstance(image, Image.Image)

    @staticmethod
    def _estimate_from_pil(image: object) -> str | None:
        from PIL import Image

        pil_img: Image.Image = image  # type: ignore[assignment]
        if pil_img.width <= 0 or pil_img.height <= 0:
            return None

        rgb_img = pil_img.convert("RGB")
        if rgb_img.width > MAX_SAMPLE_EDGE or rgb_img.height > MAX_SAMPLE_EDGE:
            rgb_img = rgb_img.copy()
            rgb_img.thumbnail((MAX_SAMPLE_EDGE, MAX_SAMPLE_EDGE))

        x_start, x_end = _roi_bounds(rgb_img.width, ROI_X_START_RATIO, ROI_X_END_RATIO)
        y_start, y_end = _roi_bounds(rgb_img.height, ROI_Y_START_RATIO, ROI_Y_END_RATIO)
        roi = rgb_img.crop((x_start, y_start, x_end, y_end))
        raw = roi.tobytes()
        if not raw:
            return None

        hsv_pixels = (
            rgb_to_opencv_hsv(raw[idx], raw[idx + 1], raw[idx + 2])
            for idx in range(0, len(raw) - 2, 3)
        )
        return estimate_dominant_color_from_hsv(hsv_pixels)

    @staticmethod
    def _estimate_from_bgr_array(array: object) -> str | None:
        size = getattr(array, "size", 0)
        shape = getattr(array, "shape", ())
        if size == 0 or len(shape) < 3 or shape[0] <= 0 or shape[1] <= 0:
            return None

        height, width = int(shape[0]), int(shape[1])
        y_start, y_end = _roi_bounds(height, ROI_Y_START_RATIO, ROI_Y_END_RATIO)
        x_start, x_end = _roi_bounds(width, ROI_X_START_RATIO, ROI_X_END_RATIO)
        roi = array[y_start:y_end, x_start:x_end]  # type: ignore[index]

        try:
            import cv2
        except ImportError:
            return estimate_dominant_color_from_hsv(_bgr_roi_to_hsv_fallback(roi))

        roi_h, roi_w = roi.shape[:2]
        if roi_w > MAX_SAMPLE_EDGE or roi_h > MAX_SAMPLE_EDGE:
            scale = min(MAX_SAMPLE_EDGE / roi_w, MAX_SAMPLE_EDGE / roi_h)
            target_size = (max(1, int(round(roi_w * scale))), max(1, int(round(roi_h * scale))))
            roi = cv2.resize(roi, target_size, interpolation=cv2.INTER_AREA)
        hsv_img = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
        flat = hsv_img.reshape(-1, 3)
        hsv_pixels = ((int(p[0]), int(p[1]), int(p[2])) for p in flat)
        return estimate_dominant_color_from_hsv(hsv_pixels)
