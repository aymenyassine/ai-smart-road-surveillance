"""Refine frontal three-field plate proposals using their frame and dividers."""

from __future__ import annotations

from PIL import Image

from app.models import BoundingBox


def locate_segmented_plate(
    image: Image.Image, search_box: BoundingBox
) -> tuple[BoundingBox, Image.Image] | None:
    box = search_box.clamp(*image.size)
    if box.width < 24 or box.height < 8:
        return None
    try:
        import cv2
        import numpy as np
    except ImportError:
        return _locate_segmented_plate_pil(image, box)
    gray = np.asarray(image.crop(tuple(box.to_list())).convert("L"))
    # Search in luminance. A dark frame can border white bodywork as well as a
    # dark grille, so consider interior contours too.
    _, bright = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
    edges = cv2.Canny(gray, 45, 120)
    best = None
    best_score = 0.0
    width, height = 224, 60
    dst = np.float32([(0, 0), (width - 1, 0), (width - 1, height - 1), (0, height - 1)])
    for mask in (bright, edges):
        contours, _ = cv2.findContours(mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        for contour in contours:
            x, y, w, h = cv2.boundingRect(contour)
            if w < 24 or h < 8 or not 2.3 <= w / h <= 5.7:
                continue
            if cv2.contourArea(contour) < w * h * 0.68:
                continue
            quad = cv2.approxPolyDP(contour, 0.025 * cv2.arcLength(contour, True), True)
            if len(quad) != 4 or not cv2.isContourConvex(quad):
                continue
            pts = sorted(quad.reshape(4, 2), key=lambda pt: pt[0])
            tl, bl = sorted(pts[:2], key=lambda pt: pt[1])
            tr, br = sorted(pts[2:], key=lambda pt: pt[1])
            transform = cv2.getPerspectiveTransform(np.float32([tl, tr, br, bl]), dst)
            face = cv2.warpPerspective(gray, transform, (width, height))
            # Separators span most of the height; glyphs are shorter. Use the
            # local paper brightness to retain thin, anti-aliased dividers.
            band = face[9:-9].astype(np.float32)
            paper = np.percentile(band, 85)
            if paper - np.percentile(band, 7) < 35:
                continue
            ink = band < paper - 28
            bars = ink.mean(axis=0)
            left, right = bars[110:145].max(), bars[163:193].max()
            if min(left, right) < 0.62:
                continue
            if not all(0.015 < ink[:, a:b].mean() < 0.55
                       for a, b in ((6, 109), (141, 169), (188, 219))):
                continue
            score = float(left + right - bars.mean())
            if score > best_score:
                best_score = score
                x1, y1 = box.x1 + x, box.y1 + y
                best = (BoundingBox(x1, y1, x1 + w, y1 + h), Image.fromarray(face).convert("RGB"))
    return best


def _otsu_threshold(hist: list[int]) -> int:
    """Compute Otsu binarization threshold from a 256-bin grayscale histogram."""
    total = sum(hist)
    if total == 0:
        return 127
    sum_all = sum(i * count for i, count in enumerate(hist))
    sum_bg = 0
    weight_bg = 0
    max_var = -1.0
    thresh = 127
    for level, count in enumerate(hist):
        weight_bg += count
        if weight_bg == 0:
            continue
        weight_fg = total - weight_bg
        if weight_fg == 0:
            break
        sum_bg += level * count
        mean_bg = sum_bg / weight_bg
        mean_fg = (sum_all - sum_bg) / weight_fg
        var = weight_bg * weight_fg * (mean_bg - mean_fg) ** 2
        if var > max_var:
            max_var = var
            thresh = level
    return thresh


def _percentile(sorted_vals: list[int], q: float) -> float:
    """Compute linear-interpolated percentile q in [0, 100] from sorted values."""
    if not sorted_vals:
        return 0.0
    pos = (q / 100.0) * (len(sorted_vals) - 1)
    lo = int(pos)
    hi = min(lo + 1, len(sorted_vals) - 1)
    frac = pos - lo
    return sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac


def _extract_bright_rectangles(
    pixels: bytes, width: int, height: int, thresh: int
) -> list[tuple[int, int, int, int]]:
    """Find axis-aligned bright connected components matching plate aspect ratio."""
    mask = [p > thresh for p in pixels]
    visited = bytearray(width * height)
    rects: list[tuple[int, int, int, int]] = []
    for idx in range(width * height):
        if not mask[idx] or visited[idx]:
            continue
        visited[idx] = 1
        stack = [idx]
        min_x = max_x = idx % width
        min_y = max_y = idx // width
        area = 0
        while stack:
            cur = stack.pop()
            area += 1
            cx = cur % width
            cy = cur // width
            if cx < min_x:
                min_x = cx
            elif cx > max_x:
                max_x = cx
            if cy < min_y:
                min_y = cy
            elif cy > max_y:
                max_y = cy
            if cx > 0 and mask[cur - 1] and not visited[cur - 1]:
                visited[cur - 1] = 1
                stack.append(cur - 1)
            if cx + 1 < width and mask[cur + 1] and not visited[cur + 1]:
                visited[cur + 1] = 1
                stack.append(cur + 1)
            if cy > 0 and mask[cur - width] and not visited[cur - width]:
                visited[cur - width] = 1
                stack.append(cur - width)
            if cy + 1 < height and mask[cur + width] and not visited[cur + width]:
                visited[cur + width] = 1
                stack.append(cur + width)
        w = max_x - min_x + 1
        h = max_y - min_y + 1
        if w >= 24 and h >= 8 and 2.3 <= w / h <= 5.7 and area >= w * h * 0.68:
            rects.append((min_x, min_y, w, h))
    return rects


def _score_plate_face_pil(face: Image.Image) -> float | None:
    """Score a 224x60 grayscale plate face candidate by divider bars and glyph bands."""
    width, height = 224, 60
    face_bytes = face.tobytes()
    band = face_bytes[9 * width : (height - 9) * width]
    band_rows = height - 18
    sorted_band = sorted(band)
    paper = _percentile(sorted_band, 85)
    if paper - _percentile(sorted_band, 7) < 35:
        return None
    ink_thresh = paper - 28
    bars = [
        sum(1 for r in range(band_rows) if band[r * width + c] < ink_thresh) / band_rows
        for c in range(width)
    ]
    left = max(bars[110:145])
    right = max(bars[163:193])
    if min(left, right) < 0.62:
        return None
    if not all(
        0.015 < sum(bars[a:b]) / (b - a) < 0.55
        for a, b in ((6, 109), (141, 169), (188, 219))
    ):
        return None
    return float(left + right - (sum(bars) / width))


def _locate_segmented_plate_pil(
    image: Image.Image, box: BoundingBox
) -> tuple[BoundingBox, Image.Image] | None:
    """Pure-PIL fallback to locate a three-field plate face inside search_box."""
    crop = image.crop(tuple(box.to_list())).convert("L")
    crop_w, crop_h = crop.size
    thresh = _otsu_threshold(crop.histogram())
    rects = _extract_bright_rectangles(crop.tobytes(), crop_w, crop_h, thresh)
    best: tuple[BoundingBox, Image.Image] | None = None
    best_score = 0.0
    for x, y, w, h in rects:
        face = crop.crop((x, y, x + w, y + h)).resize((224, 60), Image.Resampling.BILINEAR)
        score = _score_plate_face_pil(face)
        if score is not None and score > best_score:
            best_score = score
            x1, y1 = box.x1 + x, box.y1 + y
            best = (BoundingBox(x1, y1, x1 + w, y1 + h), face.convert("RGB"))
    return best
