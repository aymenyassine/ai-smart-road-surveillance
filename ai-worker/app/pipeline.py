"""Inference pipeline orchestration for AI Smart Road Surveillance."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import io
import re
from typing import Protocol
import uuid

from PIL import Image, ImageOps, UnidentifiedImageError

from app.backend_client import (
    BackendDetectionClient,
    DetectionIngestionPayload,
    DetectionIngestionResult,
)
from app.models import (
    AnalysisResult,
    BoundingBox,
    DetectorResult,
    MakeModelPrediction,
    OcrPrediction,
    VehicleDetection,
)

JPEG_MAGIC_PREFIX = b"\xff\xd8\xff"
SAFE_IDENTIFIER_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
DEFAULT_MAX_UPLOAD_BYTES = 5 * 1024 * 1024
DEFAULT_MAX_IMAGE_PIXELS = 16_777_216


class InvalidJpegError(ValueError):
    """Raised when uploaded bytes do not represent a valid, safe JPEG image."""


class BackendNotConfiguredError(RuntimeError):
    """Raised when backend ingestion is requested without a configured client."""


class DetectorPort(Protocol):
    """Port interface for vehicle and license plate detection."""

    @property
    def vehicle_model_loaded(self) -> bool:
        ...

    @property
    def plate_model_loaded(self) -> bool:
        ...

    def detect(self, image: object) -> DetectorResult:
        ...


class ColorEstimatorPort(Protocol):
    """Port interface for dominant vehicle body color estimation."""

    def estimate(self, vehicle_image: object) -> str | None:
        ...


class VehicleClassifierPort(Protocol):
    """Port interface for vehicle make and model classification."""

    @property
    def is_loaded(self) -> bool:
        ...

    def classify(self, vehicle_image: object) -> MakeModelPrediction | None:
        ...


class OcrEnginePort(Protocol):
    """Port interface for license plate OCR reading."""

    def read_plate(self, plate_image: object) -> OcrPrediction:
        ...


def validate_identifier(value: str, field_name: str) -> str:
    """Trim and validate a safe identifier matching [A-Za-z0-9_-]{1,64}."""
    normalized = value.strip() if isinstance(value, str) else ""
    if not SAFE_IDENTIFIER_PATTERN.match(normalized):
        raise ValueError(
            f"{field_name} invalide : attendu 1 à 64 caractères alphanumériques, '_' ou '-'."
        )
    return normalized


def resolve_event_id(event_id: str | None) -> str:
    """Return a validated event_id or generate a fresh UUID hex identifier."""
    if event_id is None or not event_id.strip():
        return uuid.uuid4().hex
    return validate_identifier(event_id, "event_id")


def resolve_captured_at(captured_at: str | None) -> str:
    """Return a validated ISO-8601 timestamp or the current UTC timestamp."""
    if captured_at is None or not captured_at.strip():
        return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    normalized = captured_at.strip()
    try:
        datetime.fromisoformat(normalized.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError("captured_at doit être un horodatage ISO-8601 valide.") from exc
    return normalized


def validate_jpeg_bytes(
    jpeg_bytes: bytes,
    max_bytes: int = DEFAULT_MAX_UPLOAD_BYTES,
    max_pixels: int = DEFAULT_MAX_IMAGE_PIXELS,
) -> tuple[int, int]:
    """Validate raw JPEG bytes for size, magic header, pixel budget and integrity."""
    if not isinstance(jpeg_bytes, (bytes, bytearray)) or len(jpeg_bytes) == 0:
        raise InvalidJpegError("Capture JPEG vide.")
    if len(jpeg_bytes) > max_bytes:
        raise InvalidJpegError(
            f"Capture JPEG trop volumineuse (maximum {max_bytes} octets)."
        )
    if not bytes(jpeg_bytes).startswith(JPEG_MAGIC_PREFIX):
        raise InvalidJpegError("En-tête JPEG invalide.")

    try:
        with Image.open(io.BytesIO(jpeg_bytes), formats=("JPEG",)) as image:
            width, height = image.size
            if width <= 0 or height <= 0 or width * height > max_pixels:
                raise InvalidJpegError(
                    f"Dimensions JPEG invalides ou supérieures à {max_pixels} pixels."
                )
            image.verify()
            return width, height
    except InvalidJpegError:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as exc:
        raise InvalidJpegError("Image JPEG corrompue ou illisible.") from exc


def decode_jpeg_image(
    jpeg_bytes: bytes,
    max_bytes: int = DEFAULT_MAX_UPLOAD_BYTES,
    max_pixels: int = DEFAULT_MAX_IMAGE_PIXELS,
) -> object:
    """Validate and decode JPEG bytes into an RGB Pillow image."""
    validate_jpeg_bytes(jpeg_bytes, max_bytes=max_bytes, max_pixels=max_pixels)
    try:
        with Image.open(io.BytesIO(jpeg_bytes), formats=("JPEG",)) as image:
            return image.convert("RGB")
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as exc:
        raise InvalidJpegError("Impossible de décoder l'image JPEG en RGB.") from exc


def crop_region(image: object, bbox: BoundingBox | None) -> object:
    """Safely crop a clamped bounding box from a Pillow image, falling back to full image."""
    if bbox is None:
        return image
    if not hasattr(image, "size") or not hasattr(image, "crop"):
        return image

    width, height = image.size
    clamped = bbox.clamp(width, height)
    if clamped.width <= 0 or clamped.height <= 0:
        return image
    return image.crop((clamped.x1, clamped.y1, clamped.x2, clamped.y2))


def _serialize_backend_result(
    backend_result: DetectionIngestionResult | None,
) -> dict[str, object] | None:
    if backend_result is None:
        return None
    alert_dict: dict[str, object] | None = None
    if backend_result.alert is not None:
        alert_dict = {
            "alert_id": backend_result.alert.alert_id,
            "signalement_id": backend_result.alert.signalement_id,
            "type_alerte": backend_result.alert.type_alerte,
            "statut": backend_result.alert.statut,
            "created_at": backend_result.alert.created_at,
        }
    return {
        "detection_id": backend_result.detection_id,
        "event_id": backend_result.event_id,
        "camera_id": backend_result.camera_id,
        "captured_at": backend_result.captured_at,
        "matricule_lu": backend_result.matricule_lu,
        "duplicate": backend_result.duplicate,
        "alert": alert_dict,
    }


@dataclass(frozen=True)
class PipelineExecutionResult:
    """Complete output of an inference pipeline execution."""

    event_id: str
    camera_id: str
    captured_at: str
    image_s3_key: str
    analysis: AnalysisResult
    backend_result: DetectionIngestionResult | None = None

    def to_dict(self) -> dict[str, object]:
        return {
            "event_id": self.event_id,
            "camera_id": self.camera_id,
            "captured_at": self.captured_at,
            "image_s3_key": self.image_s3_key,
            "analysis": self.analysis.to_dict(),
            "backend": _serialize_backend_result(self.backend_result),
        }


MAARIF_CAMERA_ID = "maarif-pilot"
OCR_RETRY_MAX_EDGE = 1024
OCR_RETRY_ZOOM = 2
FALLBACK_OCR_PADDING_PX = 12
FALLBACK_OCR_MIN_HEIGHT = 80
FALLBACK_OCR_UPSCALE_FACTOR = 2
FALLBACK_OCR_PAD_COLOR = (255, 255, 255)
CATEGORY_OVERRIDE_MIN_CONFIDENCE = 0.60
MAKE_MODEL_CATEGORY_MAP: dict[tuple[str, str], str] = {
    ("BMW", "3 Series Sedan 2012"): "VOITURE",
    ("Volkswagen", "Golf Hatchback 2012"): "VOITURE",
    ("Jeep", "Grand Cherokee SUV 2012"): "VOITURE",
    ("Dodge", "Caliber Wagon 2007"): "VOITURE",
    ("Mercedes-Benz", "Sprinter Van 2012"): "CAMION",
}


def _resolve_vehicle_category(
    vehicle: VehicleDetection | None,
    make_model: MakeModelPrediction | None,
) -> VehicleDetection | None:
    """Align YOLO vehicle category with high-confidence make/model classification."""
    if vehicle is None or make_model is None:
        return vehicle
    if make_model.confidence < CATEGORY_OVERRIDE_MIN_CONFIDENCE:
        return vehicle
    mapped_category = MAKE_MODEL_CATEGORY_MAP.get(
        (make_model.marque_ia, make_model.modele_ia)
    )
    if mapped_category is None or mapped_category == vehicle.categorie_ia:
        return vehicle
    return VehicleDetection(
        categorie_ia=mapped_category,
        confidence=vehicle.confidence,
        bbox=vehicle.bbox,
    )


def _prepare_fallback_ocr_crop(plate_crop: object) -> object:
    """Pad with white border and upscale small crops before fallback RapidOCR."""
    if not isinstance(plate_crop, Image.Image):
        return plate_crop
    image = plate_crop
    if image.height < FALLBACK_OCR_MIN_HEIGHT:
        image = image.resize(
            (
                max(1, image.width * FALLBACK_OCR_UPSCALE_FACTOR),
                max(1, image.height * FALLBACK_OCR_UPSCALE_FACTOR),
            ),
            Image.Resampling.LANCZOS,
        )
    padded = Image.new(
        "RGB",
        (
            image.width + 2 * FALLBACK_OCR_PADDING_PX,
            image.height + 2 * FALLBACK_OCR_PADDING_PX,
        ),
        FALLBACK_OCR_PAD_COLOR,
    )
    padded.paste(image.convert("RGB"), (FALLBACK_OCR_PADDING_PX, FALLBACK_OCR_PADDING_PX))
    return padded


class InferencePipeline:
    """Orchestrates JPEG validation, detection, color, make/model, OCR and backend ingestion."""

    def __init__(
        self,
        detector: DetectorPort,
        color_estimator: ColorEstimatorPort,
        vehicle_classifier: VehicleClassifierPort,
        ocr_engine: OcrEnginePort,
        backend_client: BackendDetectionClient | None = None,
        max_upload_bytes: int = DEFAULT_MAX_UPLOAD_BYTES,
        max_image_pixels: int = DEFAULT_MAX_IMAGE_PIXELS,
        moroccan_ocr_engine: OcrEnginePort | None = None,
    ) -> None:
        self._detector = detector
        self._color_estimator = color_estimator
        self._vehicle_classifier = vehicle_classifier
        self._ocr_engine = ocr_engine
        self._moroccan_ocr_engine = moroccan_ocr_engine
        self._backend_client = backend_client
        self._max_upload_bytes = max_upload_bytes
        self._max_image_pixels = max_image_pixels

    def model_status(self) -> dict[str, bool]:
        """Return readiness status for each ONNX model without exposing secrets."""
        return {
            "vehicle_model_loaded": bool(
                getattr(self._detector, "vehicle_model_loaded", False)
            ),
            "plate_model_loaded": bool(
                getattr(self._detector, "plate_model_loaded", False)
            ),
            "classifier_model_loaded": bool(
                getattr(self._vehicle_classifier, "is_loaded", False)
            ),
            "arabic_letter_model_loaded": bool(
                getattr(self._moroccan_ocr_engine, "dedicated_letter_classifier_loaded", False)
            ),
        }

    def _read_plate(
        self, plate_crop: object, has_plate: bool, camera_id: str
    ) -> OcrPrediction:
        if self._moroccan_ocr_engine is None:
            return self._ocr_engine.read_plate(plate_crop)
        if not has_plate:
            if camera_id == MAARIF_CAMERA_ID:
                return OcrPrediction(matricule_lu=None, confidence=None)
            return self._ocr_engine.read_plate(plate_crop)

        moroccan_result = self._moroccan_ocr_engine.read_plate(plate_crop)
        if moroccan_result.matricule_lu is not None or camera_id == MAARIF_CAMERA_ID:
            return moroccan_result
        return self._ocr_engine.read_plate(_prepare_fallback_ocr_crop(plate_crop))

    def _read_plate_with_retry(
        self, plate_crop: object, has_plate: bool, camera_id: str
    ) -> OcrPrediction:
        prediction = self._read_plate(plate_crop, has_plate, camera_id)
        if prediction.matricule_lu or not isinstance(plate_crop, Image.Image):
            return prediction
        if camera_id == MAARIF_CAMERA_ID and not has_plate:
            return prediction

        zoom_edge = min(OCR_RETRY_ZOOM * max(plate_crop.size), OCR_RETRY_MAX_EDGE)
        retry_crop = ImageOps.contain(
            plate_crop, (zoom_edge, zoom_edge), Image.Resampling.LANCZOS
        )
        retry_crop = ImageOps.autocontrast(retry_crop.convert("L")).convert("RGB")
        retry_prediction = self._read_plate(retry_crop, has_plate, camera_id)
        return retry_prediction if retry_prediction.matricule_lu else prediction

    def analyze_jpeg(
        self,
        jpeg_bytes: bytes,
        camera_id: str,
        image_s3_key: str,
        event_id: str | None = None,
        captured_at: str | None = None,
        send_to_backend: bool = False,
    ) -> PipelineExecutionResult:
        """Run full AI analysis on JPEG bytes and optionally ingest into Spring Boot."""
        validated_camera_id = validate_identifier(camera_id, "camera_id")
        resolved_event_id = resolve_event_id(event_id)
        resolved_captured_at = resolve_captured_at(captured_at)
        image = decode_jpeg_image(
            jpeg_bytes,
            max_bytes=self._max_upload_bytes,
            max_pixels=self._max_image_pixels,
        )

        detection = self._detector.detect(image)
        vehicle = detection.vehicle
        plate = detection.plate

        if vehicle is not None:
            vehicle_crop = crop_region(image, vehicle.bbox)
            couleur_ia = self._color_estimator.estimate(vehicle_crop)
            make_model = self._vehicle_classifier.classify(vehicle_crop)
            vehicle = _resolve_vehicle_category(vehicle, make_model)
        else:
            couleur_ia = None
            make_model = None

        if plate is not None:
            plate_crop = plate.rectified if plate.rectified is not None else crop_region(image, plate.bbox)
        else:
            plate_crop = crop_region(image, vehicle.bbox if vehicle is not None else None)
        ocr_prediction = self._read_plate_with_retry(
            plate_crop=plate_crop,
            has_plate=plate is not None,
            camera_id=validated_camera_id,
        )

        analysis = AnalysisResult(
            vehicle=vehicle,
            plate=plate,
            couleur_ia=couleur_ia,
            make_model=make_model,
            ocr=ocr_prediction,
        )

        backend_result: DetectionIngestionResult | None = None
        if send_to_backend:
            if self._backend_client is None:
                raise BackendNotConfiguredError(
                    "Client backend non configuré (KEYCLOAK_AI_WORKER_CLIENT_SECRET manquant)."
                )
            payload = DetectionIngestionPayload(
                event_id=resolved_event_id,
                camera_id=validated_camera_id,
                captured_at=resolved_captured_at,
                image_s3_key=image_s3_key,
                matricule_lu=analysis.matricule_lu,
                categorie_ia=analysis.categorie_ia,
                couleur_ia=analysis.couleur_ia,
                confiance_yolo=analysis.confiance_yolo,
                confiance_ocr=analysis.confiance_ocr,
                marque_ia=analysis.marque_ia,
                modele_ia=analysis.modele_ia,
                confiance_marque=analysis.confiance_marque,
            )
            backend_result = self._backend_client.send_detection(payload)

        return PipelineExecutionResult(
            event_id=resolved_event_id,
            camera_id=validated_camera_id,
            captured_at=resolved_captured_at,
            image_s3_key=image_s3_key,
            analysis=analysis,
            backend_result=backend_result,
        )
