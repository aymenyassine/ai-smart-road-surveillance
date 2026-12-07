import os
from io import BytesIO
from pathlib import Path
from shutil import which
import unittest

from PIL import Image, ImageDraw, ImageFont

from maarif_demo import (
    Reading,
    build_detection_payload,
    decide,
    normalize_plate,
    read_plate,
    read_region,
)


TESSERACT = os.environ.get("MAARIF_TEST_TESSERACT", "tesseract")


class AlertRulesTests(unittest.TestCase):
    threshold = 45.0
    reports = {"48021|ب|6"}

    def test_normalizes_whitespace_and_arabic_digits(self):
        self.assertEqual(normalize_plate("٤٨٠٢١ | ب | ٦"), "48021|ب|6")

    def test_exact_match_generates_alert(self):
        decision = decide(Reading("48021|ب|6", 75), self.reports, self.threshold)
        self.assertEqual(decision, {"status": "MATCH", "alert": "VEHICLE_MATCH"})

    def test_different_letter_at_same_number_is_not_a_match(self):
        decision = decide(Reading("48021|د|6", 75), self.reports, self.threshold)
        self.assertEqual(decision, {"status": "NO_MATCH", "alert": None})

    def test_low_confidence_does_not_match(self):
        decision = decide(Reading("48021|ب|6", 40), self.reports, self.threshold)
        self.assertEqual(decision, {"status": "UNCERTAIN", "alert": None})

    def test_crop_must_fit(self):
        with self.assertRaises(ValueError):
            read_region(Image.new("L", (200, 200)), "190,190,50,50")

    def test_build_detection_payload_rejects_unsafe_camera_event_and_s3_key(self):
        reading = Reading("48021|ب|6", 85.0)
        valid_path = Path("/tmp/capture_01.jpg")

        for bad_camera in ("../cam", "cam/1", "cam 1", "", "a" * 65):
            with self.subTest(camera_id=bad_camera):
                with self.assertRaises(ValueError):
                    build_detection_payload(
                        reading=reading,
                        image_path=valid_path,
                        image_bytes=b"img",
                        camera_id=bad_camera,
                    )

        for bad_event in ("../evt", "evt/1", "evt 1", "", "e" * 65):
            with self.subTest(event_id=bad_event):
                with self.assertRaises(ValueError):
                    build_detection_payload(
                        reading=reading,
                        image_path=valid_path,
                        image_bytes=b"img",
                        event_id=bad_event,
                    )

        for bad_key in (
            "",
            "/absolute/path.jpg",
            "detections/../secret.jpg",
            "detections\\maarif\\frame.jpg",
            "detections/maarif/bad space.jpg",
            "a" * 256,
        ):
            with self.subTest(image_s3_key=bad_key):
                with self.assertRaises(ValueError):
                    build_detection_payload(
                        reading=reading,
                        image_path=valid_path,
                        image_bytes=b"img",
                        image_s3_key=bad_key,
                    )

        with self.assertRaises(ValueError):
            build_detection_payload(
                reading=reading,
                image_path=Path("/tmp/bad..name.jpg"),
                image_bytes=b"img",
            )


@unittest.skipUnless(which(TESSERACT), "Moteur Tesseract installé séparément")
class ImageReadingTests(unittest.TestCase):
    def test_two_jpegs_drive_two_distinct_decisions(self):
        font = ImageFont.truetype("DejaVuSans-Bold.ttf", 62)
        for values, expected in [
            (("48021", "ب", "6"), "MATCH"),
            (("62738", "د", "6"), "NO_MATCH"),
        ]:
            with self.subTest(values=values):
                plate = Image.new("L", (448, 120), 255)
                draw = ImageDraw.Draw(plate)
                for x, text in zip((135, 307, 398), values):
                    draw.text((x, 57), text, font=font, fill=0, anchor="mm")
                for x in (257, 359):
                    draw.line((x, 8, x, 112), fill=0, width=3)
                jpeg = BytesIO()
                plate.save(jpeg, format="JPEG", quality=92)
                jpeg.seek(0)
                with Image.open(jpeg) as pixels:
                    reading, _ = read_plate(pixels, TESSERACT)
                self.assertEqual(reading.text, "|".join(values))
                self.assertEqual(decide(reading, {"48021|ب|6"}, 45)["status"], expected)


if __name__ == "__main__":
    unittest.main()
