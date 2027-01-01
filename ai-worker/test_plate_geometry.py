"""Regression tests for the Godot plate frame on light and dark bodywork."""

import unittest

from PIL import Image, ImageDraw

from app.models import BoundingBox
from app.plate_geometry import locate_segmented_plate


class PlateGeometryTests(unittest.TestCase):
    def test_finds_printed_face_inside_imprecise_vehicle_box(self):
        for color in ("white", "black", "red", "blue", "gray", "green", "yellow", "orange"):
            with self.subTest(color=color):
                scene = Image.new("RGB", (260, 120), color)
                draw = ImageDraw.Draw(scene)
                draw.rectangle((62, 67, 177, 100), fill="black")
                draw.rectangle((64, 69, 175, 98), fill="ivory")
                for x in (128, 153):
                    draw.line((x, 71, x, 96), fill="black", width=2)
                for x in (72, 82, 92, 102, 112, 138, 162):
                    draw.rectangle((x, 80, x+3, 89), fill="black")
                match = locate_segmented_plate(scene, BoundingBox(20, 10, 230, 115))
                self.assertIsNotNone(match)
                box, face = match
                self.assertLessEqual(abs(box.x1 - 64), 3)
                self.assertLessEqual(abs(box.y1 - 69), 3)
                self.assertEqual(face.size, (224, 60))

    def test_headlight_without_dividers_is_not_a_segmented_plate(self):
        scene = Image.new("RGB", (200, 80), "gray")
        ImageDraw.Draw(scene).rectangle((30, 30, 140, 58), fill="white")
        self.assertIsNone(locate_segmented_plate(scene, BoundingBox(0, 0, *scene.size)))
