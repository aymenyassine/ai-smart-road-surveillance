"""Data models for the AI Smart Road Surveillance inference pipeline."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from PIL import Image

VEHICLE_CATEGORIES: tuple[str, ...] = ("VOITURE", "MOTO", "BUS", "CAMION")
VEHICLE_COLORS: tuple[str, ...] = (
    "BLANC",
    "NOIR",
    "GRIS",
    "ROUGE",
    "BLEU",
    "VERT",
    "JAUNE",
    "ORANGE",
)


@dataclass(frozen=True)
class BoundingBox:
    """Axis-aligned bounding box in pixel coordinates (x1, y1, x2, y2)."""

    x1: int
    y1: int
    x2: int
    y2: int

    @property
    def width(self) -> int:
        return max(0, self.x2 - self.x1)

    @property
    def height(self) -> int:
        return max(0, self.y2 - self.y1)

    @property
    def area(self) -> int:
        return self.width * self.height

    def clamp(self, max_width: int, max_height: int) -> BoundingBox:
        """Clamp box coordinates into [0, max_width] x [0, max_height]."""
        bound_w = max(0, max_width)
        bound_h = max(0, max_height)
        clamped_x1 = max(0, min(self.x1, bound_w))
        clamped_y1 = max(0, min(self.y1, bound_h))
        clamped_x2 = max(clamped_x1, min(self.x2, bound_w))
        clamped_y2 = max(clamped_y1, min(self.y2, bound_h))
        return BoundingBox(
            x1=clamped_x1,
            y1=clamped_y1,
            x2=clamped_x2,
            y2=clamped_y2,
        )

    def to_list(self) -> list[int]:
        return [self.x1, self.y1, self.x2, self.y2]


@dataclass(frozen=True)
class VehicleDetection:
    """Detected road vehicle with its AI category, confidence and bounding box."""

    categorie_ia: str
    confidence: float
    bbox: BoundingBox


@dataclass(frozen=True)
class PlateDetection:
    """Detected license plate with its confidence and bounding box."""

    confidence: float
    bbox: BoundingBox
    rectified: Image.Image | None = field(default=None, compare=False, repr=False)


@dataclass(frozen=True)
class DetectorResult:
    """Combined output of vehicle and license plate detection."""

    vehicle: VehicleDetection | None = None
    plate: PlateDetection | None = None


@dataclass(frozen=True)
class MakeModelPrediction:
    """Predicted vehicle make and model from the classifier."""

    marque_ia: str
    modele_ia: str
    confidence: float


@dataclass(frozen=True)
class OcrPrediction:
    """License plate OCR reading and confidence."""

    matricule_lu: str | None = None
    confidence: float | None = None


@dataclass(frozen=True)
class AnalysisResult:
    """Aggregated inference result for a single vehicle capture."""

    vehicle: VehicleDetection | None
    plate: PlateDetection | None
    couleur_ia: str | None
    make_model: MakeModelPrediction | None
    ocr: OcrPrediction

    @property
    def categorie_ia(self) -> str | None:
        return self.vehicle.categorie_ia if self.vehicle is not None else None

    @property
    def confiance_yolo(self) -> float | None:
        return self.vehicle.confidence if self.vehicle is not None else None

    @property
    def matricule_lu(self) -> str | None:
        return self.ocr.matricule_lu if self.ocr is not None else None

    @property
    def confiance_ocr(self) -> float | None:
        return self.ocr.confidence if self.ocr is not None else None

    @property
    def marque_ia(self) -> str | None:
        return self.make_model.marque_ia if self.make_model is not None else None

    @property
    def modele_ia(self) -> str | None:
        return self.make_model.modele_ia if self.make_model is not None else None

    @property
    def confiance_marque(self) -> float | None:
        return self.make_model.confidence if self.make_model is not None else None

    def to_dict(self) -> dict[str, object]:
        return {
            "categorie_ia": self.categorie_ia,
            "couleur_ia": self.couleur_ia,
            "confiance_yolo": self.confiance_yolo,
            "matricule_lu": self.matricule_lu,
            "confiance_ocr": self.confiance_ocr,
            "marque_ia": self.marque_ia,
            "modele_ia": self.modele_ia,
            "confiance_marque": self.confiance_marque,
            "vehicle_bbox": (
                self.vehicle.bbox.to_list() if self.vehicle is not None else None
            ),
            "plate_bbox": (
                self.plate.bbox.to_list() if self.plate is not None else None
            ),
        }
