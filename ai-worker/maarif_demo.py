"""Read a cropped demo plate from a JPEG and check an active report."""

from argparse import ArgumentParser
from dataclasses import asdict, dataclass
import csv
from datetime import datetime, timezone
import hashlib
from io import BytesIO, StringIO
import json
from pathlib import Path
import re
import subprocess
import unicodedata

from PIL import Image, ImageDraw, ImageFont, ImageOps

from app.backend_client import (
    BackendClientConfig,
    BackendDetectionClient,
    DetectionIngestionPayload,
)


DIGITS = "0123456789"
ARABIC_LETTERS = "أابدهوطجس"
SECTIONS = ((0.02, 0.55), (0.60, 0.78), (0.83, 0.98))
DEFAULT_SERIES_FONT = "DejaVuSans-Bold.ttf"
PLATE_PATTERN = re.compile(fr"([0-9]{{1,5}})\|([{ARABIC_LETTERS}])\|([0-9]{{1,2}})")


@dataclass(frozen=True)
class Reading:
    text: str
    confidence: float


def normalize_plate(value: str) -> str:
    normalized = unicodedata.normalize("NFKC", value)
    normalized = "".join(
        str(unicodedata.decimal(char)) if char.isdecimal() else char
        for char in normalized
        if not char.isspace() and unicodedata.category(char) != "Cf"
    )
    if not PLATE_PATTERN.fullmatch(normalized):
        raise ValueError(f"Plaque de démonstration invalide : {value!r}")
    return normalized


def decide(reading: Reading, reports: set[str], threshold: float) -> dict:
    if not reading.text or reading.confidence < threshold:
        return {"status": "UNCERTAIN", "alert": None}
    if normalize_plate(reading.text) in reports:
        return {"status": "MATCH", "alert": "VEHICLE_MATCH"}
    return {"status": "NO_MATCH", "alert": None}


def ocr_image(image: Image.Image) -> Image.Image | None:
    gray = ImageOps.autocontrast(image.convert("L"))
    if gray.getextrema()[1] - gray.getextrema()[0] < 40:
        return None
    ink = gray.point(lambda shade: 255 if shade < 125 else 0)
    bounds = ink.getbbox()
    if not bounds:
        return None
    glyphs = gray.crop(bounds)
    width = max(1, round(glyphs.width * 64 / glyphs.height))
    return ImageOps.expand(
        glyphs.resize((width, 64), Image.Resampling.LANCZOS), border=14, fill=255
    )


def read_digits(image: Image.Image, executable: str, max_digits: int) -> Reading:
    prepared = ocr_image(image)
    if prepared is None:
        return Reading("", 0.0)
    with BytesIO() as encoded:
        prepared.save(encoded, format="PNG")
        pixels = encoded.getvalue()
    readings = []
    for mode in (7, 8):
        invocation = [
            executable, "stdin", "stdout", "-l", "eng", "--psm", str(mode),
            "-c", f"tessedit_char_whitelist={DIGITS}", "tsv",
        ]
        result = subprocess.run(
            invocation, input=pixels, capture_output=True, check=False, timeout=5
        )
        if result.returncode != 0:
            raise RuntimeError(result.stderr.decode(errors="replace").strip())
        words = [
            row for row in csv.DictReader(StringIO(result.stdout.decode()), delimiter="\t")
            if row.get("text", "").strip()
        ]
        if not words:
            continue
        value = "".join(row["text"].strip() for row in words)
        value = "".join(char for char in value if unicodedata.category(char) != "Cf")
        if 0 < len(value) <= max_digits and all(char in DIGITS for char in value):
            readings.append(Reading(value, min(float(row["conf"]) for row in words)))
    return max(readings, key=lambda result: result.confidence, default=Reading("", 0.0))


def series_mask(image: Image.Image) -> bytes:
    gray = ImageOps.autocontrast(image.convert("L"))
    ink = gray.point(lambda shade: 255 if shade < 150 else 0)
    bounds = ink.getbbox()
    if not bounds:
        return bytes(48 * 48)
    fitted = ImageOps.contain(ink.crop(bounds), (44, 44), Image.Resampling.LANCZOS)
    canvas = Image.new("L", (48, 48))
    canvas.paste(fitted, ((48 - fitted.width) // 2, (48 - fitted.height) // 2))
    return canvas.tobytes()


def read_series(image: Image.Image, font_path: str) -> Reading:
    # The Godot pilot ships a known plate design. Match the isolated glyph
    # against the rendering font because general OCR struggles with single letters.
    measured = series_mask(image)
    font = ImageFont.truetype(font_path, 75)
    readings = []
    for char in ARABIC_LETTERS:
        template = Image.new("L", (140, 140), 255)
        ImageDraw.Draw(template).text((70, 70), char, font=font, fill=0, anchor="mm")
        pairs = list(zip(measured, series_mask(template)))
        overlap = sum(min(left, right) for left, right in pairs)
        union = sum(max(left, right) for left, right in pairs)
        if union:
            readings.append(Reading(char, 100 * overlap / union))
    winner, runner_up = sorted(readings, key=lambda result: result.confidence, reverse=True)[:2]
    if winner.confidence - runner_up.confidence < 7:
        return Reading("", 0.0)
    return winner


def read_plate(
    image: Image.Image, executable: str = "tesseract", series_font: str = DEFAULT_SERIES_FONT
) -> tuple[Reading, list[Reading]]:
    serial, series, district = [
        image.crop((
            round(image.width * low), round(image.height * 0.10),
            round(image.width * high), round(image.height * 0.90),
        ))
        for low, high in SECTIONS
    ]
    parts = [
        read_digits(serial, executable, 5),
        read_series(series, series_font),
        read_digits(district, executable, 2),
    ]
    if not all(part.text for part in parts):
        return Reading("", 0.0), parts
    plate = "|".join(part.text for part in parts)
    return Reading(plate, min(part.confidence for part in parts)), parts


def read_region(image: Image.Image, crop: str | None, quad: str | None = None) -> Image.Image:
    if quad is not None:
        coords = [int(value) for value in quad.split(",")]
        if len(coords) != 8 or not all(
            0 <= x < image.width and 0 <= y < image.height for x, y in zip(coords[::2], coords[1::2])
        ):
            raise ValueError("Le quadrilatère doit avoir quatre points dans l’image.")
        ul, ur, lr, ll = [tuple(coords[index:index + 2]) for index in range(0, 8, 2)]
        return image.transform(
            (224, 60), Image.Transform.QUAD, (*ul, *ll, *lr, *ur), Image.Resampling.BICUBIC
        )
    if crop is None:
        return image
    x, y, width, height = (int(value) for value in crop.split(","))
    if min(x, y) < 0 or width < 15 or height < 5 or x + width > image.width or y + height > image.height:
        raise ValueError("Le cadre doit être entièrement dans le JPEG et mesurer au moins 15 × 5 px.")
    return image.crop((x, y, x + width, y + height))


def ocr_confidence_to_unit_interval(confidence_percent: float) -> float:
    return round(max(0.0, min(1.0, confidence_percent / 100.0)), 4)


SAFE_IDENTIFIER_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
SAFE_S3_KEY_PATTERN = re.compile(r"^[A-Za-z0-9._/-]{1,255}$")


def _validate_identifier(value: str, field_name: str) -> str:
    if not isinstance(value, str) or not SAFE_IDENTIFIER_PATTERN.fullmatch(value):
        raise ValueError(
            f"{field_name} invalide : 1 à 64 caractères dans [A-Za-z0-9_-] attendus."
        )
    return value


def _validate_s3_key(value: str) -> str:
    if (
        not isinstance(value, str)
        or not value
        or value.startswith("/")
        or ".." in value
        or "\\" in value
        or not SAFE_S3_KEY_PATTERN.fullmatch(value)
    ):
        raise ValueError(
            "image_s3_key invalide : clé relative sûre de 1 à 255 caractères attendue."
        )
    return value


def build_detection_payload(
    reading: Reading,
    image_path: Path,
    image_bytes: bytes,
    camera_id: str = "maarif-pilot",
    event_id: str | None = None,
    image_s3_key: str | None = None,
    captured_at: str | None = None,
) -> DetectionIngestionPayload:
    validated_camera_id = _validate_identifier(camera_id, "camera_id")
    resolved_event_id = (
        _validate_identifier(event_id, "event_id")
        if event_id is not None
        else f"maarif-{hashlib.sha256(image_bytes).hexdigest()[:24]}"
    )
    raw_s3_key = (
        image_s3_key
        if image_s3_key is not None
        else f"detections/maarif/{image_path.name}"
    )
    resolved_s3_key = _validate_s3_key(raw_s3_key)
    resolved_captured_at = (
        captured_at
        if captured_at
        else datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    )
    matricule_lu = normalize_plate(reading.text) if reading.text.strip() else None
    confiance_ocr = ocr_confidence_to_unit_interval(reading.confidence)
    return DetectionIngestionPayload(
        event_id=resolved_event_id,
        camera_id=validated_camera_id,
        captured_at=resolved_captured_at,
        matricule_lu=matricule_lu,
        confiance_ocr=confiance_ocr,
        image_s3_key=resolved_s3_key,
    )


def main() -> None:
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path, help="JPEG ou image de plaque issue de la caméra")
    region = parser.add_mutually_exclusive_group()
    region.add_argument("--crop", metavar="X,Y,L,H", help="cadre serré autour de la plaque")
    region.add_argument("--quad", metavar="X1,Y1,...,X4,Y4", help="coins haut-gauche, haut-droit, bas-droit, bas-gauche")
    parser.add_argument("--active-plate", action="append", default=[], help="plaque signalée")
    parser.add_argument("--threshold", default=45.0, type=float, help="seuil de décision de 0 à 100")
    parser.add_argument("--tesseract", default="tesseract", help="chemin du binaire")
    parser.add_argument("--series-font", default=DEFAULT_SERIES_FONT, help="fichier de la police du rendu Godot")
    parser.add_argument(
        "--send-to-backend",
        action="store_true",
        help="envoyer la détection vers le backend Spring Boot (/api/v1/internal/detections)",
    )
    parser.add_argument("--camera-id", default="maarif-pilot", help="identifiant de la caméra source")
    parser.add_argument("--event-id", default=None, help="identifiant d'événement idempotent")
    parser.add_argument("--image-s3-key", default=None, help="clé objet MinIO/S3 du cliché")
    parser.add_argument("--captured-at", default=None, help="horodatage UTC ISO-8601 (Z)")
    args = parser.parse_args()
    if not 0 <= args.threshold <= 100:
        parser.error("Le seuil doit être compris entre 0 et 100.")
    try:
        active = {normalize_plate(report) for report in args.active_plate}
        image_bytes = args.image.read_bytes()
        with Image.open(BytesIO(image_bytes)) as original:
            reading, parts = read_plate(read_region(original, args.crop, args.quad), args.tesseract, args.series_font)
        output = {
            "image": str(args.image),
            "ocr": asdict(reading),
            "sections": [asdict(part) for part in parts],
            "decision": decide(reading, active, args.threshold),
        }
        if args.send_to_backend:
            payload = build_detection_payload(
                reading=reading,
                image_path=args.image,
                image_bytes=image_bytes,
                camera_id=args.camera_id,
                event_id=args.event_id,
                image_s3_key=args.image_s3_key,
                captured_at=args.captured_at,
            )
            client = BackendDetectionClient(BackendClientConfig.from_env())
            output["backend"] = asdict(client.send_detection(payload))
    except (RuntimeError, OSError, ValueError, subprocess.TimeoutExpired) as error:
        parser.exit(2, f"Erreur : {error}\n")
    print(json.dumps(
        output,
        ensure_ascii=False,
        indent=2,
    ))


if __name__ == "__main__":
    main()
