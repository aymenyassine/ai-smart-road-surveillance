"""Unit tests for SUMO configuration and bounded OSM/network generation."""

from __future__ import annotations

import tempfile
import unittest
import http.client
import json
import urllib.error
import os
import re
import xml.etree.ElementTree as ET
from http.server import ThreadingHTTPServer
from threading import Thread
from pathlib import Path
from types import ModuleType, SimpleNamespace
from unittest.mock import patch

# The configuration and network helpers do not need a running SUMO engine.
# Keep these tests runnable on a developer host without the optional TraCI wheel.
try:
    import traci  # type: ignore[import-not-found]  # noqa: F401
except ImportError:
    import sys

    sys.modules["traci"] = ModuleType("traci")

import service


def valid_configuration() -> dict[str, object]:
    return {
        "latitude": 33.586,
        "longitude": -7.635,
        "radiusMeters": 500,
        "vehicleCount": 5,
        "cameras": [
            {
                "id": "camera-1",
                "latitude": 33.5861,
                "longitude": -7.6328,
                "height": 6,
                "yaw": 0,
                "pitch": -20,
                "fov": 70,
            }
        ],
    }


class FakeResponse:
    def __init__(self, body: bytes, content_length: str | None = None) -> None:
        self.body = body
        self.headers = {} if content_length is None else {"Content-Length": content_length}

    def __enter__(self) -> FakeResponse:
        return self

    def __exit__(self, *_args: object) -> None:
        return None

    def read(self, _size: int = -1) -> bytes:
        return self.body


class ConfigurationValidationTests(unittest.TestCase):
    def test_accepts_minimum_and_maximum_supported_counts(self) -> None:
        for count in (1, 50):
            configuration = valid_configuration()
            configuration["vehicleCount"] = count
            self.assertEqual(service.validate_configuration(configuration)["vehicleCount"], count)

    def test_accepts_radius_boundaries_and_camera_count_boundaries(self) -> None:
        for radius in (250, 1500):
            configuration = valid_configuration()
            configuration["radiusMeters"] = radius
            self.assertEqual(service.validate_configuration(configuration)["radiusMeters"], radius)

        for count in (1, 8):
            configuration = valid_configuration()
            cameras = configuration["cameras"]
            assert isinstance(cameras, list)
            cameras.extend(
                {
                    "id": f"camera-{index}",
                    "latitude": 33.586,
                    "longitude": -7.635,
                    "height": 6,
                    "yaw": 0,
                    "pitch": -10,
                    "fov": 70,
                }
                for index in range(2, count + 1)
            )
            self.assertEqual(len(service.validate_configuration(configuration)["cameras"]), count)

    def test_rejects_non_object_or_missing_required_fields(self) -> None:
        with self.assertRaises(service.RequestError):
            service.validate_configuration([])
        with self.assertRaises(service.RequestError):
            service.validate_configuration({})

    def test_rejects_out_of_range_and_non_finite_center_coordinates(self) -> None:
        for field, value in (("latitude", 85.01), ("latitude", float("nan")),
                             ("longitude", -180.01), ("longitude", float("inf")),
                             ("latitude", True)):
            configuration = valid_configuration()
            configuration[field] = value
            with self.subTest(field=field, value=value):
                with self.assertRaises(service.RequestError):
                    service.validate_configuration(configuration)

    def test_rejects_radius_and_vehicle_count_outside_limits_or_wrong_types(self) -> None:
        invalid_values = (
            ("radiusMeters", 249), ("radiusMeters", 1501), ("radiusMeters", True),
            ("vehicleCount", 0), ("vehicleCount", 51), ("vehicleCount", 2.5),
            ("vehicleCount", True),
        )
        for field, value in invalid_values:
            configuration = valid_configuration()
            configuration[field] = value
            with self.subTest(field=field, value=value):
                with self.assertRaises(service.RequestError):
                    service.validate_configuration(configuration)

    def test_rejects_empty_too_many_duplicate_or_malformed_cameras(self) -> None:
        for cameras in ([], [valid_configuration()["cameras"][0]] * 9):
            configuration = valid_configuration()
            configuration["cameras"] = cameras
            with self.subTest(camera_count=len(cameras)):
                with self.assertRaises(service.RequestError):
                    service.validate_configuration(configuration)

        configuration = valid_configuration()
        cameras = configuration["cameras"]
        assert isinstance(cameras, list)
        cameras.append(dict(cameras[0]))
        with self.assertRaisesRegex(service.RequestError, "unique"):
            service.validate_configuration(configuration)

        configuration = valid_configuration()
        cameras = configuration["cameras"]
        assert isinstance(cameras, list)
        cameras[0]["id"] = "bad/id"
        with self.assertRaises(service.RequestError):
            service.validate_configuration(configuration)

    def test_rejects_camera_coordinates_and_optics_outside_limits(self) -> None:
        invalid = (
            ("latitude", 86), ("longitude", 181), ("height", 0),
            ("height", 101), ("yaw", 361), ("pitch", -91), ("fov", 180),
        )
        for field, value in invalid:
            configuration = valid_configuration()
            cameras = configuration["cameras"]
            assert isinstance(cameras, list)
            cameras[0][field] = value
            with self.subTest(field=field, value=value):
                with self.assertRaises(service.RequestError):
                    service.validate_configuration(configuration)

    def test_rejects_oversized_or_boolean_numeric_camera_values(self) -> None:
        configuration = valid_configuration()
        cameras = configuration["cameras"]
        assert isinstance(cameras, list)
        cameras[0]["height"] = True
        with self.assertRaises(service.RequestError):
            service.validate_configuration(configuration)


class OSMGenerationTests(unittest.TestCase):
    def test_bbox_covers_radius_and_clamps_longitude_near_poles(self) -> None:
        configuration = service.validate_configuration(valid_configuration())
        west, south, east, north = service._bbox(configuration)
        self.assertLess(west, configuration["longitude"])
        self.assertGreater(east, configuration["longitude"])
        self.assertLess(south, configuration["latitude"])
        self.assertGreater(north, configuration["latitude"])

        polar = valid_configuration()
        polar["latitude"] = 85
        polar["longitude"] = 180
        polar["radiusMeters"] = 1500
        polar_cameras = polar["cameras"]
        assert isinstance(polar_cameras, list)
        polar_cameras[0]["latitude"] = 85
        polar_cameras[0]["longitude"] = 180
        west, _, east, _ = service._bbox(service.validate_configuration(polar))
        self.assertLess(west, 180)
        self.assertEqual(east, 180)

    def test_fetch_osm_writes_a_valid_network_extract(self) -> None:
        configuration = service.validate_configuration(valid_configuration())
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)
            opener = SimpleNamespace(open=lambda _request, timeout: FakeResponse(b"<osm><way id='1'/></osm>"))
            with patch.object(service.urllib.request, "build_opener", return_value=opener):
                result = service._fetch_osm(configuration, target)
            self.assertEqual(result.read_bytes(), b"<osm><way id='1'/></osm>")

    def test_fetch_osm_rejects_oversized_invalid_and_roadless_responses(self) -> None:
        configuration = service.validate_configuration(valid_configuration())
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)
            opener = SimpleNamespace(open=lambda _request, timeout: FakeResponse(b"", str(service.MAX_OSM_BYTES + 1)))
            with patch.object(service.urllib.request, "build_opener", return_value=opener):
                with self.assertRaisesRegex(service.RequestError, "12 MiB"):
                    service._fetch_osm(configuration, target)
            for body in (b"not xml", b"<osm><node id='1'/></osm>"):
                opener = SimpleNamespace(open=lambda _request, timeout, body=body: FakeResponse(body))
                with patch.object(service.urllib.request, "build_opener", return_value=opener):
                    with self.subTest(body=body):
                        with self.assertRaises(service.RequestError):
                            service._fetch_osm(configuration, target)

    def test_fetch_osm_converts_network_errors_to_safe_request_error(self) -> None:
        configuration = service.validate_configuration(valid_configuration())
        with tempfile.TemporaryDirectory() as directory:
            def unreachable(_request: object, timeout: float) -> FakeResponse:
                raise urllib.error.URLError("offline")

            opener = SimpleNamespace(open=unreachable)
            with patch.object(service.urllib.request, "build_opener", return_value=opener):
                with self.assertRaisesRegex(service.RequestError, "could not be reached"):
                    service._fetch_osm(configuration, Path(directory))

    def test_fetch_osm_maps_http_errors_to_specific_request_errors(self) -> None:
        configuration = service.validate_configuration(valid_configuration())
        cases = (
            (400, "too many map elements"),
            (429, "rate limit"),
            (504, "HTTP 504"),
        )
        with tempfile.TemporaryDirectory() as directory:
            for code, expected_fragment in cases:
                def raise_http_error(_request: object, timeout: float, status: int = code) -> FakeResponse:
                    raise urllib.error.HTTPError(
                        service.OSM_URL,
                        status,
                        "error",
                        http.client.HTTPMessage(),
                        None,
                    )

                opener = SimpleNamespace(open=raise_http_error)
                with self.subTest(code=code):
                    with patch.object(service.urllib.request, "build_opener", return_value=opener):
                        with self.assertRaisesRegex(service.RequestError, expected_fragment):
                            service._fetch_osm(configuration, Path(directory))

    def test_fetch_osm_maps_timeout_errors_to_timeout_request_error(self) -> None:
        configuration = service.validate_configuration(valid_configuration())
        errors = (
            TimeoutError("timed out"),
            urllib.error.URLError(TimeoutError("timed out")),
        )
        with tempfile.TemporaryDirectory() as directory:
            for error in errors:
                def raise_timeout(_request: object, timeout: float, exc: BaseException = error) -> FakeResponse:
                    raise exc

                opener = SimpleNamespace(open=raise_timeout)
                with self.subTest(error=type(error).__name__):
                    with patch.object(service.urllib.request, "build_opener", return_value=opener):
                        with self.assertRaisesRegex(service.RequestError, "timed out"):
                            service._fetch_osm(configuration, Path(directory))

    def test_network_generation_times_out_or_rejects_failed_netconvert(self) -> None:
        configuration = service.validate_configuration(valid_configuration())
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)
            osm_path = target / "area.osm.xml"
            osm_path.write_text("<osm><way id='1'/></osm>", encoding="utf-8")
            with patch.object(service, "_fetch_osm", return_value=osm_path), \
                    patch.object(service, "_tool", return_value="netconvert"), \
                    patch.object(service.subprocess, "run", side_effect=service.subprocess.TimeoutExpired("netconvert", 1)):
                with self.assertRaisesRegex(service.RequestError, "time limit"):
                    service._generate_network(configuration, target)

            with patch.object(service, "_fetch_osm", return_value=osm_path), \
                    patch.object(service, "_tool", return_value="netconvert"), \
                    patch.object(service.subprocess, "run", return_value=SimpleNamespace(returncode=1)):
                with self.assertRaisesRegex(service.RequestError, "routable road network"):
                    service._generate_network(configuration, target)

    def test_route_generation_creates_requested_number_of_synthetic_vehicles(self) -> None:
        configuration = service.validate_configuration(valid_configuration())
        configuration["vehicleCount"] = 6
        configuration["cameras"].append({
            "id": "camera-2", "latitude": 33.586, "longitude": -7.635,
            "height": 6, "yaw": 0, "pitch": -20, "fov": 70,
        })
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            tools = root / "tools"
            tools.mkdir()
            (tools / "randomTrips.py").write_text("# fixture", encoding="utf-8")
            target = root / "run"
            target.mkdir()
            network = target / "area.net.xml"
            network.write_text("<net/>", encoding="utf-8")

            assigned_edges: list[str] = []
            random_trips_cmd: list[str] = []

            def create_routes(command: list[str], **_kwargs: object) -> SimpleNamespace:
                if "--output-file" in command:
                    input_path = Path(command[command.index("--route-files") + 1])
                    trips = ET.parse(input_path).getroot().findall("trip")
                    assigned_edges.extend(trip.attrib["via"] for trip in trips)
                    output_path = Path(command[command.index("--output-file") + 1])
                    vehicles_xml = "".join(
                        f"<vehicle id='{trip.attrib['id']}'><route edges='a {trip.attrib['via']} b'/></vehicle>"
                        for trip in trips
                    )
                    output_path.write_text(f"<routes>{vehicles_xml}</routes>", encoding="utf-8")
                else:
                    random_trips_cmd.extend(command)
                    trip_path = Path(command[command.index("-o") + 1])
                    trips_xml = "".join(
                        f"<trip id='trip{index}' depart='{index * 2}' from='a' to='b'/>"
                        for index in range(6)
                    )
                    trip_path.write_text(f"<routes>{trips_xml}</routes>", encoding="utf-8")
                return SimpleNamespace(returncode=0)

            with patch.dict(os.environ, {"SUMO_HOME": str(root)}), \
                    patch.object(service, "_tool", side_effect=lambda name: f"/sumo/{name}"), \
                    patch.object(service, "_camera_route_edges", return_value=["camera-edge-1", "camera-edge-2"]), \
                    patch.object(service.subprocess, "run", side_effect=create_routes):
                route_path = service._generate_routes(configuration, target, network)

            period_value = float(random_trips_cmd[random_trips_cmd.index("-p") + 1])
            self.assertLessEqual(period_value, 3.0)
            self.assertIn("--trip-attributes", random_trips_cmd)
            self.assertEqual(
                random_trips_cmd[random_trips_cmd.index("--trip-attributes") + 1],
                'departLane="best" departSpeed="max"',
            )

            route_root = ET.parse(route_path).getroot()
            vtypes = route_root.findall("vType")
            self.assertEqual(
                [(vtype.attrib["id"], vtype.attrib["vClass"], vtype.attrib["length"]) for vtype in vtypes],
                [
                    ("berline", "passenger", "4.5"),
                    ("compacte", "passenger", "4.2"),
                    ("suv", "passenger", "4.7"),
                    ("utilitaire", "passenger", "5.4"),
                    ("break", "passenger", "4.6"),
                ],
            )
            self.assertEqual([child.tag for child in list(route_root)[:5]], ["vType"] * 5)

            vehicles = route_root.findall("vehicle")
            self.assertEqual(len(vehicles), 6)
            self.assertEqual(configuration["cameraRouteEdges"], ["camera-edge-1", "camera-edge-2"])
            self.assertEqual(
                assigned_edges,
                ["camera-edge-1", "camera-edge-2", "camera-edge-1", "camera-edge-2", "camera-edge-1", "camera-edge-2"],
            )
            self.assertEqual(
                [vehicle.attrib["id"] for vehicle in vehicles],
                ["vehicle-01", "vehicle-02", "vehicle-03", "vehicle-04", "vehicle-05", "vehicle-06"],
            )
            self.assertEqual(
                [vehicle.attrib["type"] for vehicle in vehicles],
                ["berline", "compacte", "suv", "utilitaire", "break", "berline"],
            )
            plates = [vehicle.find("param").attrib["value"] for vehicle in vehicles]
            self.assertEqual(
                plates[:5],
                ["48021|ب|6", "53142|أ|6", "62738|د|6", "71463|ب|6", "86325|ه|6"],
            )
            moroccan_pattern = re.compile(r"^\d{5}\|[أبدهوحطم]\|[61]$")
            for plate in plates:
                self.assertRegex(plate, moroccan_pattern)

    def test_route_generation_rejects_incomplete_or_timed_out_generation(self) -> None:
        configuration = service.validate_configuration(valid_configuration())
        configuration["vehicleCount"] = 2
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            tools = root / "tools"
            tools.mkdir()
            (tools / "randomTrips.py").write_text("# fixture", encoding="utf-8")
            target = root / "run"
            target.mkdir()
            network = target / "area.net.xml"
            network.write_text("<net/>", encoding="utf-8")

            def create_one_route(command: list[str], **_kwargs: object) -> SimpleNamespace:
                trip_path = Path(command[command.index("-o") + 1])
                trip_path.write_text(
                    "<routes><trip id='trip0' depart='0' from='a' to='b'/></routes>",
                    encoding="utf-8",
                )
                return SimpleNamespace(returncode=0)

            with patch.dict(os.environ, {"SUMO_HOME": str(root)}), \
                    patch.object(service, "_tool", side_effect=lambda name: f"/sumo/{name}"), \
                    patch.object(service, "_camera_route_edges", return_value=["camera-edge"]), \
                    patch.object(service.subprocess, "run", side_effect=create_one_route):
                with self.assertRaisesRegex(service.RequestError, "generated 1 of 2"):
                    service._generate_routes(configuration, target, network)

            with patch.dict(os.environ, {"SUMO_HOME": str(root)}), \
                    patch.object(service, "_tool", side_effect=lambda name: f"/sumo/{name}"), \
                    patch.object(service.subprocess, "run", side_effect=service.subprocess.TimeoutExpired("randomTrips.py", 1)):
                with self.assertRaisesRegex(service.RequestError, "time limit"):
                    service._generate_routes(configuration, target, network)

    def test_route_generation_rejects_trip_that_does_not_cross_assigned_camera(self) -> None:
        configuration = service.validate_configuration(valid_configuration())
        configuration["vehicleCount"] = 2
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            tools = root / "tools"
            tools.mkdir()
            (tools / "randomTrips.py").write_text("# fixture", encoding="utf-8")
            target = root / "run"
            target.mkdir()
            network = target / "area.net.xml"
            network.write_text("<net/>", encoding="utf-8")

            def route_trip(command: list[str], **_kwargs: object) -> SimpleNamespace:
                if "--output-file" in command:
                    Path(command[command.index("--output-file") + 1]).write_text(
                        "<routes><vehicle id='vehicle-01'><route edges='from to'/></vehicle>"
                        "<vehicle id='vehicle-02'><route edges='from to'/></vehicle></routes>",
                        encoding="utf-8",
                    )
                else:
                    Path(command[command.index("-o") + 1]).write_text(
                        "<routes><trip id='trip0' depart='0' from='from' to='to'/>"
                        "<trip id='trip1' depart='1' from='from' to='to'/></routes>",
                        encoding="utf-8",
                    )
                return SimpleNamespace(returncode=0)

            with patch.dict(os.environ, {"SUMO_HOME": str(root)}), \
                    patch.object(service, "_tool", side_effect=lambda name: f"/sumo/{name}"), \
                    patch.object(service, "_camera_route_edges", return_value=["camera-edge"]), \
                    patch.object(service.subprocess, "run", side_effect=route_trip):
                with self.assertRaisesRegex(service.RequestError, "does not cross its assigned camera"):
                    service._generate_routes(configuration, target, network)

    def test_route_generation_handles_duplicate_camera_edges(self) -> None:
        configuration = service.validate_configuration(valid_configuration())
        configuration["vehicleCount"] = 3
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            tools = root / "tools"
            tools.mkdir()
            (tools / "randomTrips.py").write_text("# fixture", encoding="utf-8")
            target = root / "run"
            target.mkdir()
            network = target / "area.net.xml"
            network.write_text("<net/>", encoding="utf-8")
            assigned: list[str] = []

            def route_trip(command: list[str], **_kwargs: object) -> SimpleNamespace:
                if "--output-file" in command:
                    trips = ET.parse(command[command.index("--route-files") + 1]).getroot().findall("trip")
                    assigned.extend(trip.get("via", "") for trip in trips)
                    vehicles = "".join(
                        f"<vehicle id='{trip.get('id')}'><route edges='a shared-edge b'/></vehicle>"
                        for trip in trips
                    )
                    Path(command[command.index("--output-file") + 1]).write_text(
                        f"<routes>{vehicles}</routes>", encoding="utf-8"
                    )
                else:
                    Path(command[command.index("-o") + 1]).write_text(
                        "<routes>" + "".join(
                            f"<trip id='trip{i}' depart='{i}' from='a' to='b'/>" for i in range(3)
                        ) + "</routes>", encoding="utf-8"
                    )
                return SimpleNamespace(returncode=0)

            with patch.dict(os.environ, {"SUMO_HOME": str(root)}), \
                    patch.object(service, "_tool", side_effect=lambda name: f"/sumo/{name}"), \
                    patch.object(service, "_camera_route_edges", return_value=["shared-edge", "shared-edge"]), \
                    patch.object(service.subprocess, "run", side_effect=route_trip):
                service._generate_routes(configuration, target, network)

            self.assertEqual(assigned, ["shared-edge", "shared-edge", "shared-edge"])

    def test_route_generation_with_fewer_vehicles_than_cameras_uses_first_round_robin_camera(self) -> None:
        configuration = service.validate_configuration(valid_configuration())
        configuration["vehicleCount"] = 1
        configuration["cameras"].append({
            "id": "camera-2", "latitude": 33.586, "longitude": -7.635,
            "height": 6, "yaw": 0, "pitch": -20, "fov": 70,
        })
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            tools = root / "tools"
            tools.mkdir()
            (tools / "randomTrips.py").write_text("# fixture", encoding="utf-8")
            target = root / "run"
            target.mkdir()
            network = target / "area.net.xml"
            network.write_text("<net/>", encoding="utf-8")
            assigned: list[str] = []

            def route_trip(command: list[str], **_kwargs: object) -> SimpleNamespace:
                if "--output-file" in command:
                    trip = ET.parse(command[command.index("--route-files") + 1]).getroot().find("trip")
                    assert trip is not None
                    assigned.append(trip.get("via", ""))
                    Path(command[command.index("--output-file") + 1]).write_text(
                        f"<routes><vehicle id='{trip.get('id')}'><route edges='a edge-1 b'/></vehicle></routes>",
                        encoding="utf-8",
                    )
                else:
                    Path(command[command.index("-o") + 1]).write_text(
                        "<routes><trip id='trip0' depart='0' from='a' to='b'/></routes>",
                        encoding="utf-8",
                    )
                return SimpleNamespace(returncode=0)

            with patch.dict(os.environ, {"SUMO_HOME": str(root)}), \
                    patch.object(service, "_tool", side_effect=lambda name: f"/sumo/{name}"), \
                    patch.object(service, "_camera_route_edges", return_value=["edge-1", "edge-2"]), \
                    patch.object(service.subprocess, "run", side_effect=route_trip):
                service._generate_routes(configuration, target, network)

            self.assertEqual(assigned, ["edge-1"])

    def test_camera_projection_interpolates_and_clamps_on_selected_lane(self) -> None:
        shape = ((0.0, 0.0), (10.0, 0.0), (10.0, 10.0))
        self.assertEqual(service._point_on_polyline(shape, 5.0), (5.0, 0.0))
        self.assertEqual(service._point_on_polyline(shape, 15.0), (10.0, 5.0))
        self.assertEqual(service._point_on_polyline(shape, 100.0), (10.0, 10.0))
        self.assertEqual(service._point_on_polyline(shape, -1.0), (0.0, 0.0))
        with self.assertRaisesRegex(service.RequestError, "empty lane geometry"):
            service._point_on_polyline((), 0.0)


class SumoControllerLifecycleTests(unittest.TestCase):
    def test_prepare_start_pause_resume_stop_transitions_without_real_traci(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            controller = service.SumoController()
            net = root / "area.net.xml"
            route = root / "traffic.rou.xml"

            def generate_network(_configuration: dict[str, object], target: Path) -> Path:
                result = target / "area.net.xml"
                result.write_text("<net/>", encoding="utf-8")
                return result

            def generate_routes(_configuration: dict[str, object], target: Path, _net: Path) -> Path:
                result = target / "traffic.rou.xml"
                result.write_text("<routes/>", encoding="utf-8")
                return result

            class ReadyThread:
                def __init__(self, target: object, daemon: bool) -> None:
                    self._target = target

                def start(self) -> None:
                    controller.network = {"lanes": [{"id": "lane-1"}], "projection": {}, "cameras": []}

                def is_alive(self) -> bool:
                    return False

                def join(self, timeout: float | None = None) -> None:
                    return None

            with patch.object(service, "ROOT", root), \
                    patch.object(service, "_generate_network", side_effect=generate_network), \
                    patch.object(service, "_generate_routes", side_effect=generate_routes), \
                    patch.object(service.threading, "Thread", ReadyThread):
                prepared = controller.prepare(valid_configuration())
                self.assertEqual(prepared["status"], "PREPARED")
                self.assertEqual(prepared["vehicleCount"], 5)
                self.assertEqual(prepared["cameraCount"], 1)
                self.assertTrue(controller.sumocfg.is_file())

                running = controller.start()
                self.assertEqual(running["status"], "RUNNING")
                self.assertEqual(controller.pause()["status"], "PAUSED")
                self.assertEqual(controller.resume()["status"], "RUNNING")
                stopped = controller.stop()
                self.assertEqual(stopped["status"], "STOPPED")
                self.assertIsNone(controller.workspace)

    def test_prepare_generation_failure_cleans_partial_workspace(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            controller = service.SumoController()

            def fail_network(_configuration: dict[str, object], target: Path) -> Path:
                partial = target / "partial.osm.xml"
                partial.write_text("partial", encoding="utf-8")
                raise service.RequestError("network generation failed")

            with patch.object(service, "ROOT", root), \
                    patch.object(service, "_generate_network", side_effect=fail_network):
                with self.assertRaisesRegex(service.RequestError, "network generation failed"):
                    controller.prepare(valid_configuration())

            self.assertEqual(controller.state, "STOPPED")
            self.assertIsNone(controller.workspace)
            self.assertEqual(list(root.iterdir()), [])

    def test_lifecycle_rejects_invalid_transitions(self) -> None:
        controller = service.SumoController()
        with self.assertRaisesRegex(service.RequestError, "not running"):
            controller.pause()
        with self.assertRaisesRegex(service.RequestError, "not paused"):
            controller.resume()


class SumoHttpContractTests(unittest.TestCase):
    def setUp(self) -> None:
        self.calls: list[tuple[str, object]] = []

        class StubController:
            def __init__(inner_self) -> None:
                inner_self.status_payload = {"status": "STOPPED", "error": None, "vehicleCount": 0, "cameraCount": 0}
                inner_self.network = {"lanes": [], "projection": None, "cameras": []}
                inner_self.vehicles = {"time": 0, "vehicles": [], "finished": True}

            def prepare(inner_self, data: object) -> dict[str, object]:
                self.calls.append(("prepare", data))
                inner_self.status_payload = {"status": "PREPARED", "error": None, "vehicleCount": 2, "cameraCount": 1}
                return inner_self.status_payload

            def start(inner_self) -> dict[str, object]:
                self.calls.append(("start", {}))
                inner_self.status_payload["status"] = "RUNNING"
                return inner_self.status_payload

            def pause(inner_self) -> dict[str, object]:
                self.calls.append(("pause", {}))
                inner_self.status_payload["status"] = "PAUSED"
                return inner_self.status_payload

            def resume(inner_self) -> dict[str, object]:
                self.calls.append(("resume", {}))
                inner_self.status_payload["status"] = "RUNNING"
                return inner_self.status_payload

            def stop(inner_self) -> dict[str, object]:
                self.calls.append(("stop", {}))
                inner_self.status_payload["status"] = "STOPPED"
                return inner_self.status_payload

            def status(inner_self) -> dict[str, object]:
                return inner_self.status_payload

        self.controller = StubController()
        self.controller_patch = patch.object(service, "controller", self.controller)
        self.controller_patch.start()
        self.token_patch = patch.dict(os.environ, {"SUMO_SERVICE_TOKEN": "unit-test-sumo-service-token-please"})
        self.token_patch.start()
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), service.handler())
        self.server_thread = Thread(target=self.server.serve_forever, daemon=True)
        self.server_thread.start()
        self.connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=2)

    def tearDown(self) -> None:
        self.connection.close()
        self.server.shutdown()
        self.server.server_close()
        self.server_thread.join(timeout=2)
        self.controller_patch.stop()
        self.token_patch.stop()

    def post(self, path: str, payload: object) -> tuple[int, dict[str, object]]:
        self.connection.request("POST", path, body=json.dumps(payload), headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer unit-test-sumo-service-token-please",
        })
        response = self.connection.getresponse()
        return response.status, json.loads(response.read())

    def test_public_lifecycle_routes_forward_typed_json_and_return_status(self) -> None:
        configuration = valid_configuration()
        expected_sequence = [
            ("prepare", configuration),
            ("start", {}),
            ("pause", {}),
            ("resume", {}),
            ("stop", {}),
        ]
        for route, payload in (("/prepare", configuration), ("/start", {}), ("/pause", {}),
                               ("/resume", {}), ("/stop", {})):
            status, result = self.post(route, payload)
            self.assertEqual(status, 200)
            self.assertIn("status", result)
        self.assertEqual(self.calls, expected_sequence)

    def test_rejects_invalid_json_and_unknown_route_with_client_errors(self) -> None:
        self.connection.request("POST", "/prepare", body="not-json", headers={
            "Content-Type": "application/json", "Authorization": "Bearer unit-test-sumo-service-token-please"
        })
        response = self.connection.getresponse()
        self.assertEqual(response.status, 400)
        response.read()

        self.connection.request("POST", "/unknown", body="{}", headers={
            "Content-Type": "application/json", "Authorization": "Bearer unit-test-sumo-service-token-please"
        })
        response = self.connection.getresponse()
        self.assertEqual(response.status, 404)
        response.read()

        self.assertEqual(self.calls, [])

    def test_lifecycle_route_rejects_missing_or_wrong_service_token(self) -> None:
        for headers in (
            {"Content-Type": "application/json"},
            {"Content-Type": "application/json", "Authorization": "Bearer wrong-token"},
        ):
            self.connection.request("POST", "/start", body="{}", headers=headers)
            response = self.connection.getresponse()
            self.assertEqual(response.status, 401)
            response.read()
        self.assertEqual(self.calls, [])

    def test_vehicles_endpoint_exposes_latitude_and_longitude(self) -> None:
        real_controller = service.SumoController()
        real_controller.state = "RUNNING"
        real_controller.config = {"cameras": []}
        real_controller.sumocfg = Path("simulation.sumocfg")

        fake_traci = SimpleNamespace(
            start=lambda _cmd: None,
            close=lambda: None,
            simulationStep=lambda: None,
            lane=SimpleNamespace(getIDList=lambda: ()),
            simulation=SimpleNamespace(
                convertGeo=lambda x, y: (-7.635 + x * 1e-5, 33.586 + y * 1e-5),
                getTime=lambda: 1.2,
                getMinExpectedNumber=lambda: 1,
            ),
            vehicle=SimpleNamespace(
                getIDList=lambda: ("vehicle-01",),
                getPosition=lambda _vid: (10.0, 20.0),
                getAngle=lambda _vid: 90.0,
                getLength=lambda _vid: 4.5,
                getParameter=lambda _vid, _key: "PFA-001",
                getTypeID=lambda _vid: "passenger",
            ),
        )

        http_result: dict[str, object] = {}

        def stop_after_one_step(_seconds: float) -> None:
            self.connection.request(
                "GET",
                "/vehicles",
                headers={"Authorization": "Bearer unit-test-sumo-service-token-please"},
            )
            response = self.connection.getresponse()
            http_result["status"] = response.status
            http_result["body"] = json.loads(response.read())
            real_controller.state = "STOPPED"

        with patch.object(service, "controller", real_controller), \
                patch.object(service, "traci", fake_traci), \
                patch.object(service, "_tool", return_value="sumo"), \
                patch.object(service.time, "sleep", side_effect=stop_after_one_step):
            real_controller._run()

        self.assertEqual(http_result["status"], 200)
        body = http_result["body"]
        assert isinstance(body, dict)
        self.assertEqual(body["time"], 1.2)
        self.assertFalse(body["finished"])
        vehicles = body["vehicles"]
        assert isinstance(vehicles, list)
        self.assertEqual(len(vehicles), 1)
        self.assertEqual(vehicles[0]["id"], "vehicle-01")
        self.assertAlmostEqual(vehicles[0]["longitude"], -7.6349)
        self.assertAlmostEqual(vehicles[0]["latitude"], 33.5862)
        self.assertEqual(vehicles[0]["x"], 10.0)
        self.assertEqual(vehicles[0]["y"], 20.0)
        self.assertEqual(vehicles[0]["angle"], 90.0)
        self.assertEqual(vehicles[0]["length"], 4.5)
        self.assertEqual(vehicles[0]["plate"], "PFA-001")
        self.assertEqual(vehicles[0]["vtype"], "passenger")


class CameraPlacementTests(unittest.TestCase):
    def test_projects_camera_onto_routed_passenger_lane_ignoring_sidewalk(self) -> None:
        fake_traci = SimpleNamespace(
            simulation=SimpleNamespace(convertGeo=lambda lon, lat, fromGeo=False: (12.0, 4.0)),
            edge=SimpleNamespace(getLaneNumber=lambda edge_id: 2),
            lane=SimpleNamespace(
                getAllowed=lambda lane_id: ("pedestrian",) if lane_id.endswith("_0") else ("passenger",),
                getDisallowed=lambda lane_id: (),
                getShape=lambda lane_id: ((0.0, 0.0), (20.0, 0.0)) if lane_id.endswith("_1") else ((0.0, 3.0), (20.0, 3.0)),
            ),
        )
        with patch.object(service, "traci", fake_traci):
            lane_id, point = service._resolve_camera_placement(
                {"id": "cam-1", "latitude": 33.586, "longitude": -7.635},
                "edge-42",
            )
        self.assertEqual(lane_id, "edge-42_1")
        self.assertEqual(point, (12.0, 0.0))

    def test_projects_camera_onto_center_passenger_lane_when_multiple_exist(self) -> None:
        shapes = {
            "edge-7_0": ((0.0, 6.0), (20.0, 6.0)),
            "edge-7_1": ((0.0, 3.0), (20.0, 3.0)),
            "edge-7_2": ((0.0, 0.0), (20.0, 0.0)),
            "edge-7_3": ((0.0, -3.0), (20.0, -3.0)),
        }
        fake_traci = SimpleNamespace(
            simulation=SimpleNamespace(convertGeo=lambda lon, lat, fromGeo=False: (10.0, 5.0)),
            edge=SimpleNamespace(getLaneNumber=lambda _edge_id: 4),
            lane=SimpleNamespace(
                getAllowed=lambda lane_id: ("pedestrian",) if lane_id.endswith("_0") else ("passenger",),
                getDisallowed=lambda _lane_id: (),
                getShape=lambda lane_id: shapes[lane_id],
            ),
        )
        with patch.object(service, "traci", fake_traci):
            lane_id, point = service._resolve_camera_placement(
                {"id": "cam-1", "latitude": 33.586, "longitude": -7.635},
                "edge-7",
            )
        self.assertEqual(lane_id, "edge-7_2")
        self.assertEqual(point, (10.0, 0.0))

    def test_camera_route_edges_filters_short_edges_when_long_edge_is_available(self) -> None:
        class FakeEdge:
            def __init__(self, edge_id: str, length: float, passenger: bool = True) -> None:
                self._id = edge_id
                self._length = length
                self._passenger = passenger

            def getID(self) -> str:
                return self._id

            def allows(self, vclass: str) -> bool:
                return self._passenger and vclass == "passenger"

            def getLength(self) -> float:
                return self._length

        fake_network = SimpleNamespace(
            convertLonLat2XY=lambda lon, lat: (100.0, 200.0),
            getNeighboringEdges=lambda _x, _y, _r: [
                (FakeEdge("short-stub", 8.0), 2.0),
                (FakeEdge("long-road", 25.0), 12.0),
                (FakeEdge("farther-long-road", 40.0), 30.0),
            ],
        )
        fake_sumolib = ModuleType("sumolib")
        fake_sumolib.net = SimpleNamespace(readNet=lambda _path: fake_network)  # type: ignore[attr-defined]
        configuration = service.validate_configuration(valid_configuration())
        with patch.dict(service.sys.modules, {"sumolib": fake_sumolib}):
            edges = service._camera_route_edges(configuration, Path("area.net.xml"))
        self.assertEqual(edges, ["long-road"])

    def test_camera_route_edges_falls_back_to_short_edge_when_none_reaches_minimum_length(self) -> None:
        class FakeEdge:
            def __init__(self, edge_id: str, length: float) -> None:
                self._id = edge_id
                self._length = length

            def getID(self) -> str:
                return self._id

            def allows(self, vclass: str) -> bool:
                return vclass == "passenger"

            def getLength(self) -> float:
                return self._length

        fake_network = SimpleNamespace(
            convertLonLat2XY=lambda lon, lat: (100.0, 200.0),
            getNeighboringEdges=lambda _x, _y, _r: [
                (FakeEdge("short-near", 8.0), 3.0),
                (FakeEdge("short-far", 12.0), 9.0),
            ],
        )
        fake_sumolib = ModuleType("sumolib")
        fake_sumolib.net = SimpleNamespace(readNet=lambda _path: fake_network)  # type: ignore[attr-defined]
        configuration = service.validate_configuration(valid_configuration())
        with patch.dict(service.sys.modules, {"sumolib": fake_sumolib}):
            edges = service._camera_route_edges(configuration, Path("area.net.xml"))
        self.assertEqual(edges, ["short-near"])


if __name__ == "__main__":
    unittest.main()
