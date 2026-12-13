"""Vehicle and license plate detection using YOLO11 ONNX with OpenCV plate fallback."""

from __future__ import annotations

import logging
import math
from collections.abc import Callable, Sequence
from pathlib import Path

from .models import BoundingBox, DetectorResult, PlateDetection, VehicleDetection
from .onnx_runtime import create_onnx_session

logger = logging.getLogger(__name__)

COCO_VEHICLE_CLASSES: dict[int, str] = {
    2: "VOITURE",
    3: "MOTO",
    5: "BUS",
    7: "CAMION",
}
PLATE_CLASS_ID: int = 0
YOLO_INPUT_SIZE: int = 640

DEFAULT_IOU_THRESHOLD: float = 0.45
LETTERBOX_FILL_VALUE: int = 114
OPENCV_PLATE_MIN_BRIGHTNESS: int = 180
OPENCV_PLATE_MIN_HEIGHT: int = 8
OPENCV_PLATE_MIN_ASPECT_RATIO: float = 2.0
OPENCV_PLATE_MAX_ASPECT_RATIO: float = 6.0
OPENCV_PLATE_MIN_SOLIDITY: float = 0.60
OPENCV_PLATE_MIN_LIGHT_RATIO: float = 0.45
OPENCV_PLATE_MAX_LIGHT_RATIO: float = 0.98
OPENCV_PLATE_FALLBACK_CONFIDENCE: float = 0.50


def compute_letterbox_params(
    orig_width: int,
    orig_height: int,
    target_size: int = YOLO_INPUT_SIZE,
) -> tuple[float, int, int, int, int]:
    """Compute (scale, new_w, new_h, pad_x, pad_y) for square letterbox resizing."""
    if orig_width <= 0 or orig_height <= 0 or target_size <= 0:
        raise ValueError("Image and target dimensions must be strictly positive.")
    scale = min(target_size / orig_width, target_size / orig_height)
    new_w = max(1, int(round(orig_width * scale)))
    new_h = max(1, int(round(orig_height * scale)))
    pad_x = (target_size - new_w) // 2
    pad_y = (target_size - new_h) // 2
    return scale, new_w, new_h, pad_x, pad_y


def unscale_xywh_to_bbox(
    cx: float,
    cy: float,
    w: float,
    h: float,
    scale: float,
    pad_x: int,
    pad_y: int,
    orig_width: int,
    orig_height: int,
) -> BoundingBox:
    """Convert letterboxed (cx, cy, w, h) coordinates to a clamped original BoundingBox."""
    if scale <= 0:
        raise ValueError("Scale must be strictly positive.")
    x1 = int(round((cx - w / 2.0 - pad_x) / scale))
    y1 = int(round((cy - h / 2.0 - pad_y) / scale))
    x2 = int(round((cx + w / 2.0 - pad_x) / scale))
    y2 = int(round((cy + h / 2.0 - pad_y) / scale))
    return BoundingBox(x1=x1, y1=y1, x2=x2, y2=y2).clamp(orig_width, orig_height)


def compute_iou(box_a: BoundingBox, box_b: BoundingBox) -> float:
    """Compute Intersection-over-Union between two bounding boxes."""
    inter_x1 = max(box_a.x1, box_b.x1)
    inter_y1 = max(box_a.y1, box_b.y1)
    inter_x2 = min(box_a.x2, box_b.x2)
    inter_y2 = min(box_a.y2, box_b.y2)
    inter_w = max(0, inter_x2 - inter_x1)
    inter_h = max(0, inter_y2 - inter_y1)
    inter_area = inter_w * inter_h
    if inter_area <= 0:
        return 0.0
    union_area = box_a.area + box_b.area - inter_area
    if union_area <= 0:
        return 0.0
    return inter_area / union_area


def apply_nms(
    candidates: Sequence[tuple[int, float, BoundingBox]],
    iou_threshold: float = DEFAULT_IOU_THRESHOLD,
) -> list[tuple[int, float, BoundingBox]]:
    """Apply greedy Non-Maximum Suppression sorted by descending confidence."""
    if not candidates:
        return []
    ordered = sorted(candidates, key=lambda item: item[1], reverse=True)
    kept: list[tuple[int, float, BoundingBox]] = []
    for candidate in ordered:
        _, _, box = candidate
        if all(compute_iou(box, kept_box) < iou_threshold for _, _, kept_box in kept):
            kept.append(candidate)
    return kept


def _normalize_yolo_rows(
    raw_output: Sequence[Sequence[float]],
    allowed_classes: set[int],
) -> list[list[float]]:
    num_rows = len(raw_output)
    if num_rows == 0:
        return []
    num_cols = len(raw_output[0])
    if num_cols == 0:
        return []

    min_features = (max(allowed_classes) + 5) if allowed_classes else 5
    channel_first = (
        num_cols < min_features <= num_rows
        or (not (num_rows < min_features <= num_cols) and num_rows <= num_cols)
    )
    if channel_first:
        return [
            [float(raw_output[r][c]) for r in range(num_rows)]
            for c in range(num_cols)
        ]
    return [[float(value) for value in row] for row in raw_output]


def decode_yolo_output(
    raw_output: Sequence[Sequence[float]],
    orig_width: int,
    orig_height: int,
    allowed_classes: set[int],
    conf_threshold: float,
    target_size: int = YOLO_INPUT_SIZE,
    iou_threshold: float = DEFAULT_IOU_THRESHOLD,
) -> list[tuple[int, float, BoundingBox]]:
    """Decode raw YOLO11 output into filtered, NMS-suppressed (class_id, score, bbox)."""
    if not allowed_classes or orig_width <= 0 or orig_height <= 0:
        return []

    anchors = _normalize_yolo_rows(raw_output, allowed_classes)
    if not anchors:
        return []

    scale, _, _, pad_x, pad_y = compute_letterbox_params(
        orig_width=orig_width,
        orig_height=orig_height,
        target_size=target_size,
    )
    candidates: list[tuple[int, float, BoundingBox]] = []

    for anchor in anchors:
        if len(anchor) < 5:
            continue
        cx, cy, width, height = anchor[0], anchor[1], anchor[2], anchor[3]
        if not (
            math.isfinite(cx)
            and math.isfinite(cy)
            and math.isfinite(width)
            and math.isfinite(height)
            and width > 0.0
            and height > 0.0
        ):
            continue

        class_scores = anchor[4:]
        best_class_id = max(range(len(class_scores)), key=lambda idx: class_scores[idx])
        best_score = class_scores[best_class_id]
        if best_class_id not in allowed_classes:
            continue
        if not math.isfinite(best_score) or best_score < conf_threshold or best_score > 1.0:
            continue

        bbox = unscale_xywh_to_bbox(
            cx=cx,
            cy=cy,
            w=width,
            h=height,
            scale=scale,
            pad_x=pad_x,
            pad_y=pad_y,
            orig_width=orig_width,
            orig_height=orig_height,
        )
        if bbox.area > 0:
            candidates.append((best_class_id, best_score, bbox))

    return apply_nms(candidates, iou_threshold=iou_threshold)


def _extract_image_size(image: object) -> tuple[int, int] | None:
    if hasattr(image, "width") and hasattr(image, "height"):
        width = int(getattr(image, "width"))
        height = int(getattr(image, "height"))
        return (width, height) if width > 0 and height > 0 else None
    shape = getattr(image, "shape", None)
    if shape is not None and len(shape) >= 2:
        height, width = int(shape[0]), int(shape[1])
        return (width, height) if width > 0 and height > 0 else None
    return None


def _crop_image(image: object, bbox: BoundingBox) -> object:
    if hasattr(image, "crop"):
        return image.crop((bbox.x1, bbox.y1, bbox.x2, bbox.y2))  # type: ignore[attr-defined]
    return image[bbox.y1 : bbox.y2, bbox.x1 : bbox.x2]  # type: ignore[index]


def _translate_bbox(
    bbox: BoundingBox,
    offset_x: int,
    offset_y: int,
    max_width: int,
    max_height: int,
) -> BoundingBox:
    return BoundingBox(
        x1=bbox.x1 + offset_x,
        y1=bbox.y1 + offset_y,
        x2=bbox.x2 + offset_x,
        y2=bbox.y2 + offset_y,
    ).clamp(max_width, max_height)


def _to_bgr_ndarray(image: object) -> object | None:
    if getattr(image, "ndim", None) == 3:
        return image
    try:
        import numpy as np
        from PIL import Image
    except ImportError:
        return None
    if isinstance(image, Image.Image):
        rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
        return rgb[:, :, ::-1].copy()
    return None


def _build_letterbox_blob(image: object, target_size: int) -> object:
    try:
        import cv2
        import numpy as np
    except ImportError:
        return image

    bgr = _to_bgr_ndarray(image)
    if bgr is None:
        return image

    orig_h, orig_w = int(bgr.shape[0]), int(bgr.shape[1])  # type: ignore[attr-defined]
    _, new_w, new_h, pad_x, pad_y = compute_letterbox_params(
        orig_width=orig_w,
        orig_height=orig_h,
        target_size=target_size,
    )
    resized = cv2.resize(bgr, (new_w, new_h), interpolation=cv2.INTER_LINEAR)
    canvas = np.full(
        (target_size, target_size, 3),
        LETTERBOX_FILL_VALUE,
        dtype=np.uint8,
    )
    canvas[pad_y : pad_y + new_h, pad_x : pad_x + new_w] = resized
    rgb = canvas[:, :, ::-1].astype(np.float32) / 255.0
    chw = np.transpose(rgb, (2, 0, 1))
    return np.expand_dims(chw, axis=0)


def _unwrap_onnx_output(raw_output: object) -> Sequence[Sequence[float]]:
    if hasattr(raw_output, "ndim"):
        ndim = int(getattr(raw_output, "ndim"))
        if ndim == 3:
            return raw_output[0].tolist()  # type: ignore[index,attr-defined]
        if ndim == 2:
            return raw_output.tolist()  # type: ignore[attr-defined]
    if isinstance(raw_output, Sequence) and raw_output:
        first = raw_output[0]
        if isinstance(first, Sequence) and first and isinstance(first[0], Sequence):
            return first  # type: ignore[return-value]
    return raw_output  # type: ignore[return-value]


def _resolve_confined_path(base_dir: Path, filename: str, label: str) -> Path:
    if not isinstance(filename, str) or not filename.strip():
        raise ValueError(f"{label} must be a non-empty relative path.")
    target = (base_dir / filename).resolve()
    if not target.is_relative_to(base_dir):
        raise ValueError(f"{label} escapes models_dir: {filename!r}")
    return target


class YoloOnnxDetector:
    """Lazy-loading ONNX vehicle and plate detector with OpenCV plate fallback."""

    def __init__(
        self,
        models_dir: Path | str,
        vehicle_model_filename: str = "vehicle_detector.onnx",
        plate_model_filename: str = "plate_detector.onnx",
        vehicle_conf_threshold: float = 0.35,
        plate_conf_threshold: float = 0.35,
        session_factory: Callable[[Path], object] | None = None,
    ) -> None:
        base_dir = Path(models_dir).resolve()
        self._models_dir = base_dir
        self._vehicle_model_path = _resolve_confined_path(
            base_dir, vehicle_model_filename, "vehicle_model_filename"
        )
        self._plate_model_path = _resolve_confined_path(
            base_dir, plate_model_filename, "plate_model_filename"
        )
        self._vehicle_conf_threshold = vehicle_conf_threshold
        self._plate_conf_threshold = plate_conf_threshold
        self._session_factory = session_factory

        self._vehicle_session: object | None = None
        self._plate_session: object | None = None
        self._vehicle_load_attempted = False
        self._plate_load_attempted = False

    @property
    def vehicle_model_loaded(self) -> bool:
        return self._get_vehicle_session() is not None

    @property
    def plate_model_loaded(self) -> bool:
        return self._get_plate_session() is not None

    def _load_session(self, model_path: Path) -> object | None:
        if not model_path.is_file():
            return None
        if self._session_factory is not None:
            try:
                return self._session_factory(model_path)
            except Exception as exc:  # pragma: no cover - defensive
                logger.warning("Failed to create custom ONNX session for %s: %s", model_path.name, exc)
                return None
        try:
            return create_onnx_session(model_path)
        except ImportError:
            logger.info("onnxruntime is not installed; skipping ONNX model %s.", model_path.name)
            return None
        except Exception as exc:
            logger.warning("Failed to load ONNX model %s: %s", model_path.name, exc)
            return None

    def _get_vehicle_session(self) -> object | None:
        if not self._vehicle_load_attempted:
            self._vehicle_load_attempted = True
            self._vehicle_session = self._load_session(self._vehicle_model_path)
        return self._vehicle_session

    def _get_plate_session(self) -> object | None:
        if not self._plate_load_attempted:
            self._plate_load_attempted = True
            self._plate_session = self._load_session(self._plate_model_path)
        return self._plate_session

    def _run_yolo_session(
        self,
        session: object,
        image: object,
        allowed_classes: set[int],
        conf_threshold: float,
    ) -> list[tuple[int, float, BoundingBox]]:
        size = _extract_image_size(image)
        if size is None:
            return []
        orig_width, orig_height = size

        input_meta = session.get_inputs()[0]  # type: ignore[attr-defined]
        input_shape = getattr(input_meta, "shape", ())
        target_size = (
            int(input_shape[-1])
            if len(input_shape) >= 4 and isinstance(input_shape[-1], int) and input_shape[-1] > 0
            else YOLO_INPUT_SIZE
        )
        blob = _build_letterbox_blob(image, target_size=target_size)
        outputs = session.run(None, {input_meta.name: blob})  # type: ignore[attr-defined]
        if not outputs:
            return []
        raw_matrix = _unwrap_onnx_output(outputs[0])
        return decode_yolo_output(
            raw_output=raw_matrix,
            orig_width=orig_width,
            orig_height=orig_height,
            allowed_classes=allowed_classes,
            conf_threshold=conf_threshold,
            target_size=target_size,
        )

    def detect_vehicle(self, image: object) -> VehicleDetection | None:
        """Detect the primary road vehicle in the image using the YOLO ONNX model."""
        if image is None:
            return None
        session = self._get_vehicle_session()
        if session is None:
            return None

        hits = self._run_yolo_session(
            session=session,
            image=image,
            allowed_classes=set(COCO_VEHICLE_CLASSES.keys()),
            conf_threshold=self._vehicle_conf_threshold,
        )
        if not hits:
            return None
        class_id, confidence, bbox = max(hits, key=lambda item: (item[2].area, item[1]))
        return VehicleDetection(
            categorie_ia=COCO_VEHICLE_CLASSES[class_id],
            confidence=float(confidence),
            bbox=bbox,
        )

    def detect_plate(
        self,
        image: object,
        vehicle_bbox: BoundingBox | None = None,
    ) -> PlateDetection | None:
        """Use YOLO to propose a plate, then fit its printed face for OCR."""
        from PIL import Image
        from .plate_geometry import locate_segmented_plate

        proposal = self._propose_plate(image, vehicle_bbox)
        if not isinstance(image, Image.Image):
            return proposal
        search_regions = []
        if proposal is not None:
            b = proposal.bbox
            dx, dy = max(4, b.width // 5), max(4, b.height // 2)
            search_regions.append(BoundingBox(b.x1 - dx, b.y1 - dy, b.x2 + dx, b.y2 + dy))
        search_regions.append(vehicle_bbox or BoundingBox(0, 0, *image.size))
        for index, region in enumerate(search_regions):
            match = locate_segmented_plate(image, region)
            if match is not None:
                bbox, rectified = match
                confidence = (proposal.confidence if proposal is not None and index == 0
                              else OPENCV_PLATE_FALLBACK_CONFIDENCE)
                return PlateDetection(confidence, bbox, rectified)
        return proposal

    def _propose_plate(
        self,
        image: object,
        vehicle_bbox: BoundingBox | None = None,
    ) -> PlateDetection | None:
        """Detect the license plate via YOLO ONNX or fallback OpenCV contour heuristic."""
        if image is None:
            return None
        size = _extract_image_size(image)
        if size is None:
            return None
        full_width, full_height = size

        session = self._get_plate_session()
        if session is None:
            return self._detect_plate_opencv(image, vehicle_bbox)

        region = image
        offset_x, offset_y = 0, 0
        if vehicle_bbox is not None:
            clamped = vehicle_bbox.clamp(full_width, full_height)
            if clamped.area > 0:
                region = _crop_image(image, clamped)
                offset_x, offset_y = clamped.x1, clamped.y1

        hits = self._run_yolo_session(
            session=session,
            image=region,
            allowed_classes={PLATE_CLASS_ID},
            conf_threshold=self._plate_conf_threshold,
        )
        if not hits:
            # The ONNX plate model is trained on real plates and can miss
            # synthetic/Godot plates. Try the local bright-contour fallback
            # before giving up, even when the ONNX model itself is available.
            return self._detect_plate_opencv(image, vehicle_bbox)
        _, confidence, local_bbox = hits[0]
        full_bbox = _translate_bbox(
            local_bbox,
            offset_x=offset_x,
            offset_y=offset_y,
            max_width=full_width,
            max_height=full_height,
        )
        if full_bbox.area <= 0:
            return None
        return PlateDetection(confidence=float(confidence), bbox=full_bbox)

    def _detect_plate_opencv(
        self,
        image: object,
        vehicle_bbox: BoundingBox | None = None,
    ) -> PlateDetection | None:
        try:
            import cv2
        except ImportError:
            return None

        bgr = _to_bgr_ndarray(image)
        if bgr is None:
            return None

        full_height, full_width = int(bgr.shape[0]), int(bgr.shape[1])  # type: ignore[attr-defined]
        region = bgr
        offset_x, offset_y = 0, 0
        if vehicle_bbox is not None:
            clamped = vehicle_bbox.clamp(full_width, full_height)
            if clamped.area > 0:
                region = bgr[clamped.y1 : clamped.y2, clamped.x1 : clamped.x2]  # type: ignore[index]
                offset_x, offset_y = clamped.x1, clamped.y1

        gray = cv2.cvtColor(region, cv2.COLOR_BGR2GRAY)
        otsu_thresh, _ = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
        _, bright = cv2.threshold(
            gray,
            max(OPENCV_PLATE_MIN_BRIGHTNESS, float(otsu_thresh)),
            255,
            cv2.THRESH_BINARY,
        )
        contours, _ = cv2.findContours(bright, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)

        region_h, region_w = int(region.shape[0]), int(region.shape[1])  # type: ignore[attr-defined]
        best_area = 0
        best_bbox: BoundingBox | None = None

        for contour in contours:
            x, y, w, h = cv2.boundingRect(contour)
            area = w * h
            if h < OPENCV_PLATE_MIN_HEIGHT or area <= best_area:
                continue
            aspect_ratio = w / h
            if not (OPENCV_PLATE_MIN_ASPECT_RATIO <= aspect_ratio <= OPENCV_PLATE_MAX_ASPECT_RATIO):
                continue
            if w == region_w and h < region_h * 0.8:
                continue
            if cv2.contourArea(contour) < OPENCV_PLATE_MIN_SOLIDITY * area:
                continue
            light_ratio = cv2.countNonZero(bright[y : y + h, x : x + w]) / area
            if OPENCV_PLATE_MIN_LIGHT_RATIO <= light_ratio <= OPENCV_PLATE_MAX_LIGHT_RATIO:
                best_area = area
                best_bbox = BoundingBox(x1=x, y1=y, x2=x + w, y2=y + h)

        if best_bbox is None:
            return None
        full_bbox = _translate_bbox(
            best_bbox,
            offset_x=offset_x,
            offset_y=offset_y,
            max_width=full_width,
            max_height=full_height,
        )
        return PlateDetection(confidence=OPENCV_PLATE_FALLBACK_CONFIDENCE, bbox=full_bbox)

    def detect(self, image: object) -> DetectorResult:
        """Run vehicle and license plate detection and return a DetectorResult."""
        vehicle = self.detect_vehicle(image)
        plate = self.detect_plate(
            image,
            vehicle_bbox=vehicle.bbox if vehicle is not None else None,
        )
        return DetectorResult(vehicle=vehicle, plate=plate)
