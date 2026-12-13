"""Refine frontal three-field plate proposals using their frame and dividers."""

from __future__ import annotations

from PIL import Image

from app.models import BoundingBox


def locate_segmented_plate(
    image: Image.Image, search_box: BoundingBox
) -> tuple[BoundingBox, Image.Image] | None:
    try:
        import cv2
        import numpy as np
    except ImportError:
        return None

    box = search_box.clamp(*image.size)
    if box.width < 24 or box.height < 8:
        return None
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
