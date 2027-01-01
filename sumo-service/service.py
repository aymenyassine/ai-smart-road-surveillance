"""Bounded HTTP controller for a single SUMO/TraCI run."""

from __future__ import annotations

import json
import hmac
import math
import os
import random
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import traci

OSM_URL = "https://api.openstreetmap.org/api/0.6/map"
MAX_BODY_BYTES = 16 * 1024
MAX_OSM_BYTES = 12 * 1024 * 1024
MAX_NETWORK_BYTES = 48 * 1024 * 1024
MAX_ROUTE_BYTES = 4 * 1024 * 1024
OSM_TIMEOUT_SECONDS = 20
PROCESS_TIMEOUT_SECONDS = 90
MAX_RADIUS_METERS = 1500
MIN_RADIUS_METERS = 250
MIN_VEHICLES = 1
MAX_VEHICLES = 50
MAX_CAMERAS = 8
VEHICLE_DEPART_PERIOD_SECONDS = 2.0
MIN_CAMERA_EDGE_LENGTH_METERS = 15.0
PILOT_MOROCCAN_PLATES: tuple[str, ...] = (
    "48021|ب|6",
    "53142|أ|6",
    "62738|د|6",
    "71463|ب|6",
    "86325|ه|6",
)
MOROCCAN_PLATE_LETTERS: tuple[str, ...] = ("أ", "ب", "د", "ه", "و", "ح", "ط", "م")
MOROCCAN_PLATE_REGIONS: tuple[str, ...] = ("6", "1")
VEHICLE_TYPES: tuple[tuple[str, str], ...] = (
    ("berline", "4.5"),
    ("compacte", "4.2"),
    ("suv", "4.7"),
    ("utilitaire", "5.4"),
    ("break", "4.6"),
)
ROOT = Path(os.environ.get("SUMO_GENERATED_DIR", "/tmp/smartroad-sumo")).resolve()


class RequestError(ValueError):
    """A request failed validation or couldn't produce a routable network."""


class NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def json_bytes(payload: object) -> bytes:
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def valid_service_token(token: str) -> bool:
    normalized = token.strip()
    return len(normalized) >= 32 and not normalized.upper().startswith("CHANGE_ME")


def _finite_number(value: Any, name: str, low: float, high: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise RequestError(f"{name} must be numeric")
    result = float(value)
    if not math.isfinite(result) or not low <= result <= high:
        raise RequestError(f"{name} must be between {low} and {high}")
    return result


def validate_configuration(data: object) -> dict[str, Any]:
    if not isinstance(data, dict):
        raise RequestError("JSON object required")
    latitude = _finite_number(data.get("latitude"), "latitude", -85.0, 85.0)
    longitude = _finite_number(data.get("longitude"), "longitude", -180.0, 180.0)
    radius = _finite_number(data.get("radiusMeters"), "radiusMeters", MIN_RADIUS_METERS, MAX_RADIUS_METERS)
    count_value = data.get("vehicleCount")
    if isinstance(count_value, bool) or not isinstance(count_value, int) or not MIN_VEHICLES <= count_value <= MAX_VEHICLES:
        raise RequestError(f"vehicleCount must be an integer between {MIN_VEHICLES} and {MAX_VEHICLES}")
    cameras = data.get("cameras")
    if not isinstance(cameras, list) or not 1 <= len(cameras) <= MAX_CAMERAS:
        raise RequestError(f"cameras must contain 1 to {MAX_CAMERAS} entries")
    checked_cameras = []
    seen: set[str] = set()
    for camera in cameras:
        if not isinstance(camera, dict):
            raise RequestError("each camera must be an object")
        camera_id = camera.get("id")
        if not isinstance(camera_id, str) or not 1 <= len(camera_id) <= 64 or not all(c in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-" for c in camera_id):
            raise RequestError("camera id must use 1-64 letters, digits, '_' or '-'")
        if camera_id in seen:
            raise RequestError("camera ids must be unique")
        seen.add(camera_id)
        checked_cameras.append({
            "id": camera_id,
            "latitude": _finite_number(camera.get("latitude"), "camera latitude", -85.0, 85.0),
            "longitude": _finite_number(camera.get("longitude"), "camera longitude", -180.0, 180.0),
            "height": _finite_number(camera.get("height"), "camera height", 0.1, 100.0),
            "yaw": _finite_number(camera.get("yaw"), "camera yaw", -360.0, 360.0),
            "pitch": _finite_number(camera.get("pitch"), "camera pitch", -90.0, 90.0),
            "fov": _finite_number(camera.get("fov"), "camera fov", 10.0, 179.0),
        })
    for camera in checked_cameras:
        if _geo_distance_meters(latitude, longitude, camera["latitude"], camera["longitude"]) > radius:
            raise RequestError(f"Camera {camera['id']} must be inside the selected radius")
    return {"latitude": latitude, "longitude": longitude, "radiusMeters": radius,
            "vehicleCount": count_value, "cameras": checked_cameras}


def _bbox(config: dict[str, Any]) -> tuple[float, float, float, float]:
    lat_pad = config["radiusMeters"] / 111_320.0
    cosine = math.cos(math.radians(config["latitude"]))
    lon_pad = min(180.0, config["radiusMeters"] / (111_320.0 * cosine))
    lat = config["latitude"]
    lon = config["longitude"]
    return max(-180.0, lon - lon_pad), max(-90.0, lat - lat_pad), min(180.0, lon + lon_pad), min(90.0, lat + lat_pad)


def _osm_http_error_message(code: int) -> str:
    """Map an OpenStreetMap HTTP error status code to a safe user-facing message."""
    if code == 400:
        return "OpenStreetMap rejected this area (too many map elements); try a smaller radius"
    if code in (429, 509):
        return "OpenStreetMap rate limit reached; wait a moment and try again"
    if 500 <= code < 600:
        return f"OpenStreetMap service returned HTTP {code}; try again or use a smaller radius"
    return f"OpenStreetMap returned HTTP {code}; check the selected location"


def _fetch_osm(config: dict[str, Any], target: Path) -> Path:
    west, south, east, north = _bbox(config)
    url = f"{OSM_URL}?bbox={west:.6f},{south:.6f},{east:.6f},{north:.6f}"
    request = urllib.request.Request(url, headers={"User-Agent": "SmartRoadPFA/1.0 (academic simulation)"})
    try:
        opener = urllib.request.build_opener(NoRedirectHandler())
        with opener.open(request, timeout=OSM_TIMEOUT_SECONDS) as response:
            length = response.headers.get("Content-Length")
            if length and int(length) > MAX_OSM_BYTES:
                raise RequestError("OSM network exceeds the 12 MiB response limit")
            payload = response.read(MAX_OSM_BYTES + 1)
    except urllib.error.HTTPError as exc:
        code = exc.code
        exc.close()
        raise RequestError(_osm_http_error_message(code)) from exc
    except TimeoutError as exc:
        raise RequestError("OpenStreetMap timed out; try a smaller radius or retry") from exc
    except (urllib.error.URLError, OSError) as exc:
        if isinstance(exc, urllib.error.URLError) and isinstance(exc.reason, TimeoutError):
            raise RequestError("OpenStreetMap timed out; try a smaller radius or retry") from exc
        raise RequestError("OpenStreetMap could not be reached; check the selected location and network") from exc
    if len(payload) > MAX_OSM_BYTES:
        raise RequestError("OSM network exceeds the 12 MiB response limit")
    try:
        decoded_payload = payload.decode("utf-8", errors="strict")
        upper_payload = decoded_payload.upper()
        if "<!DOCTYPE" in upper_payload or "<!ENTITY" in upper_payload:
            raise RequestError("OpenStreetMap response contains a prohibited XML declaration")
        root = ET.fromstring(decoded_payload)
    except (ET.ParseError, UnicodeDecodeError) as exc:
        raise RequestError("OpenStreetMap returned invalid XML for this area") from exc
    if not root.findall("way"):
        raise RequestError("No usable roads found in this OpenStreetMap area")
    path = target / "area.osm.xml"
    path.write_bytes(payload)
    return path


def _tool(name: str) -> str:
    found = shutil.which(name)
    if found:
        return found
    raise RequestError(f"Required SUMO tool '{name}' is missing from the service image")


def _generate_network(config: dict[str, Any], target: Path) -> Path:
    osm_path = _fetch_osm(config, target)
    net_path = target / "area.net.xml"
    netconvert = _tool("netconvert")
    try:
        completed = subprocess.run(
            [netconvert, "--osm-files", str(osm_path), "--output-file", str(net_path),
             "--geometry.remove", "--roundabouts.guess", "--ramps.guess", "--junctions.join"],
            check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=PROCESS_TIMEOUT_SECONDS,
        )
    except subprocess.TimeoutExpired as exc:
        raise RequestError("SUMO network conversion exceeded its time limit") from exc
    if completed.returncode != 0 or not net_path.is_file():
        raise RequestError("No routable road network could be generated for this area")
    if net_path.stat().st_size > MAX_NETWORK_BYTES:
        raise RequestError("Generated road network exceeds the 48 MiB size limit")
    return net_path


def _moroccan_plate(plate_number: int) -> str:
    if 1 <= plate_number <= len(PILOT_MOROCCAN_PLATES):
        return PILOT_MOROCCAN_PLATES[plate_number - 1]
    digits = 10000 + ((plate_number * 7919) % 89999)
    letter = MOROCCAN_PLATE_LETTERS[(plate_number - 1) % len(MOROCCAN_PLATE_LETTERS)]
    region = MOROCCAN_PLATE_REGIONS[(plate_number - 1) % len(MOROCCAN_PLATE_REGIONS)]
    return f"{digits}|{letter}|{region}"


def _generate_routes(config: dict[str, Any], target: Path, net_path: Path) -> Path:
    random_trips = Path(os.environ.get("SUMO_HOME", "/usr/share/sumo")).resolve() / "tools" / "randomTrips.py"
    if not random_trips.is_file():
        raise RequestError("SUMO randomTrips.py is missing from the service image")
    route_path = target / "traffic.rou.xml"
    trip_path = target / "traffic.trips.xml"
    end_time = max(10, int(config["vehicleCount"] * VEHICLE_DEPART_PERIOD_SECONDS))
    period = VEHICLE_DEPART_PERIOD_SECONDS
    random_route_path = target / "random.rou.xml"
    command = [
        "python", str(random_trips), "-n", str(net_path), "-r", str(random_route_path),
        "-o", str(trip_path), "-e", str(end_time), "-p", str(period),
        "--seed", "42", "--vehicle-class", "passenger",
        "--trip-attributes", 'departLane="best" departSpeed="max"', "--validate",
    ]
    try:
        completed = subprocess.run(command, check=False, stdout=subprocess.DEVNULL,
                                   stderr=subprocess.DEVNULL,
                                   timeout=PROCESS_TIMEOUT_SECONDS)
    except subprocess.TimeoutExpired as exc:
        raise RequestError("SUMO route generation exceeded its time limit") from exc
    if completed.returncode != 0 or not trip_path.is_file():
        raise RequestError("SUMO could not create routes in this area; choose a location with connected roads")
    if trip_path.stat().st_size > MAX_ROUTE_BYTES or (random_route_path.is_file() and random_route_path.stat().st_size > MAX_ROUTE_BYTES):
        raise RequestError("Generated random trips exceed the 4 MiB size limit")

    camera_edges = _camera_route_edges(config, net_path)
    try:
        trip_root = ET.parse(trip_path).getroot()
    except ET.ParseError as exc:
        raise RequestError("SUMO generated invalid random trips for this area") from exc
    trips = trip_root.findall("trip")
    if len(trips) < config["vehicleCount"]:
        raise RequestError(f"SUMO generated {len(trips)} of {config['vehicleCount']} requested trips")
    for extra_trip in trips[config["vehicleCount"]:]:
        trip_root.remove(extra_trip)
    trips = trips[:config["vehicleCount"]]

    expected_camera_edges: dict[str, str] = {}
    for index, trip in enumerate(trips):
        vehicle_id = f"vehicle-{index + 1:02d}"
        camera_edge = camera_edges[index % len(camera_edges)]
        trip.set("id", vehicle_id)
        existing_via = trip.get("via", "").split()
        trip.set("via", " ".join([*existing_via, camera_edge]).strip())
        expected_camera_edges[vehicle_id] = camera_edge
    ET.ElementTree(trip_root).write(trip_path, encoding="utf-8", xml_declaration=True)

    route_path = target / "traffic.routed.xml"
    duarouter = _tool("duarouter")
    try:
        routed = subprocess.run(
            [duarouter, "--net-file", str(net_path), "--route-files", str(trip_path),
             "--output-file", str(route_path), "--routing-algorithm", "astar"],
            check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=PROCESS_TIMEOUT_SECONDS,
        )
    except subprocess.TimeoutExpired as exc:
        raise RequestError("SUMO waypoint routing exceeded its time limit") from exc
    if routed.returncode != 0 or not route_path.is_file():
        raise RequestError("SUMO could not route every random trip through its assigned camera")
    if route_path.stat().st_size > MAX_ROUTE_BYTES:
        raise RequestError("Generated vehicle routes exceed the 4 MiB size limit")
    try:
        route_root = ET.parse(route_path).getroot()
    except ET.ParseError as exc:
        raise RequestError("SUMO generated invalid routed trips for this area") from exc
    vehicles = route_root.findall("vehicle")
    if len(vehicles) != config["vehicleCount"]:
        raise RequestError(f"SUMO generated {len(vehicles)} of {config['vehicleCount']} requested vehicles")
    for index, (vtype_id, length) in enumerate(VEHICLE_TYPES):
        vtype_element = ET.Element("vType", {
            "id": vtype_id,
            "vClass": "passenger",
            "length": length,
        })
        route_root.insert(index, vtype_element)
    for vehicle in vehicles:
        vehicle_id = vehicle.get("id", "")
        expected_edge = expected_camera_edges.get(vehicle_id)
        route = vehicle.find("route")
        if expected_edge is None or route is None or expected_edge not in route.get("edges", "").split():
            raise RequestError("A generated random trip does not cross its assigned camera")
        plate_number = int(vehicle_id.removeprefix("vehicle-"))
        vtype_id = VEHICLE_TYPES[(plate_number - 1) % len(VEHICLE_TYPES)][0]
        vehicle.set("type", vtype_id)
        ET.SubElement(vehicle, "param", {"key": "plate", "value": _moroccan_plate(plate_number)})
    ET.ElementTree(route_root).write(route_path, encoding="utf-8", xml_declaration=True)
    if route_path.stat().st_size > MAX_ROUTE_BYTES:
        raise RequestError("Generated vehicle routes exceed the 4 MiB size limit")
    config["cameraRouteEdges"] = camera_edges
    return route_path


def _camera_route_edges(config: dict[str, Any], net_path: Path) -> list[str]:
    tools_path = str(Path(os.environ.get("SUMO_HOME", "/usr/share/sumo")).resolve() / "tools")
    if tools_path not in sys.path:
        sys.path.insert(0, tools_path)
    try:
        import sumolib

        network = sumolib.net.readNet(str(net_path))
    except (ImportError, OSError, ValueError) as exc:
        raise RequestError("SUMO could not load the generated road network for camera routing") from exc

    result: list[str] = []
    for camera in config["cameras"]:
        try:
            x, y = network.convertLonLat2XY(camera["longitude"], camera["latitude"])
            neighbors = network.getNeighboringEdges(x, y, 100.0)
        except (AttributeError, RuntimeError, ValueError) as exc:
            raise RequestError(f"Camera {camera['id']} cannot be matched to a road in this area") from exc
        usable = [
            (edge, distance) for edge, distance in neighbors
            if not edge.getID().startswith(":") and edge.allows("passenger")
        ]
        if not usable:
            raise RequestError(f"Camera {camera['id']} is not within 100 m of a passenger road")
        long_enough = [
            (edge, distance) for edge, distance in usable
            if edge.getLength() >= MIN_CAMERA_EDGE_LENGTH_METERS
        ]
        candidates = long_enough or usable
        result.append(min(candidates, key=lambda item: item[1])[0].getID())
    return result


def _write_config(net_path: Path, route_path: Path, target: Path) -> Path:
    config_path = target / "simulation.sumocfg"
    root = ET.Element("configuration")
    inputs = ET.SubElement(root, "input")
    ET.SubElement(inputs, "net-file", {"value": net_path.name})
    ET.SubElement(inputs, "route-files", {"value": route_path.name})
    ET.SubElement(ET.SubElement(root, "time"), "begin", {"value": "0"})
    ET.SubElement(ET.SubElement(root, "time"), "step-length", {"value": "0.2"})
    ET.ElementTree(root).write(config_path, encoding="utf-8", xml_declaration=True)
    return config_path


class SumoController:
    def __init__(self) -> None:
        self.lock = threading.RLock()
        self.state = "STOPPED"
        self.config: dict[str, Any] | None = None
        self.workspace: Path | None = None
        self.network: dict[str, Any] = {"lanes": [], "projection": None}
        self.vehicles: dict[str, Any] = {"time": 0, "vehicles": [], "finished": True}
        self.thread: threading.Thread | None = None
        self.error: str | None = None
        self.last_prepare_time = 0.0

    def prepare(self, data: object) -> dict[str, Any]:
        configuration = validate_configuration(data)
        with self.lock:
            if self.state != "STOPPED":
                raise RequestError("Stop the current simulation before preparing another")
            now = time.monotonic()
            if now - self.last_prepare_time < 3:
                raise RequestError("Wait before preparing another OSM scenario")
            self.last_prepare_time = now
            self.state = "PREPARING"
            self._cleanup_workspace()
            try:
                ROOT.mkdir(parents=True, exist_ok=True)
                self.workspace = Path(tempfile.mkdtemp(prefix="run-", dir=ROOT)).resolve()
            except OSError as exc:
                self.state = "STOPPED"
                raise RequestError("Could not create a temporary scenario workspace") from exc
        try:
            net_path = _generate_network(configuration, self.workspace)
            route_path = _generate_routes(configuration, self.workspace, net_path)
            sumocfg = _write_config(net_path, route_path, self.workspace)
            with self.lock:
                self.config = configuration
                self.sumocfg = sumocfg
                self.state = "PREPARED"
                self.error = None
            return {"status": self.state, "vehicleCount": configuration["vehicleCount"],
                    "cameraCount": len(configuration["cameras"]), "cameras": configuration["cameras"]}
        except Exception:
            with self.lock:
                self._cleanup_workspace()
            self.state = "STOPPED"
            raise

    def start(self) -> dict[str, Any]:
        with self.lock:
            if self.state not in {"PREPARED", "STOPPED"}:
                raise RequestError("Simulation is already active")
            if self.state == "STOPPED":
                default = {"latitude": 33.585956, "longitude": -7.6356758,
                           "radiusMeters": 500, "vehicleCount": 5,
                           "cameras": [{"id": "maarif-pilot", "latitude": 33.5861,
                               "longitude": -7.6328, "height": 6, "yaw": 0, "pitch": -20, "fov": 70}]}
                self.config = default
                self.sumocfg = Path("/scenario/maarif.sumocfg")
            self.error = None
            self.state = "RUNNING"
            self.thread = threading.Thread(target=self._run, daemon=True)
            self.thread.start()
            deadline = time.monotonic() + 10
            while self.state == "RUNNING" and not self.network["lanes"] and time.monotonic() < deadline:
                self.lock.release()
                time.sleep(0.05)
                self.lock.acquire()
            if not self.network["lanes"]:
                self._stop_locked()
                raise RequestError(self.error or "SUMO did not become ready")
            return self.status()

    def _run(self) -> None:
        try:
            traci.start([_tool("sumo"), "-c", str(self.sumocfg), "--no-step-log", "true"])
            lanes = []
            for lane_id in traci.lane.getIDList():
                if lane_id.startswith(":"):
                    continue
                lanes.append({"id": lane_id, "width": traci.lane.getWidth(lane_id),
                              "shape": traci.lane.getShape(lane_id)})
            cameras = []
            expected_edges = self.config.get("cameraRouteEdges", []) if self.config else []
            for camera_index, camera in enumerate(self.config["cameras"] if self.config else []):
                expected_edge = expected_edges[camera_index] if camera_index < len(expected_edges) else None
                lane_id, point = _resolve_camera_placement(camera, expected_edge)
                snapped_lon, snapped_lat = traci.simulation.convertGeo(point[0], point[1])
                if _geo_distance_meters(camera["latitude"], camera["longitude"], snapped_lat, snapped_lon) > 100:
                    raise RequestError(f"Camera {camera['id']} is more than 100 m from a usable road")
                cameras.append({**camera, "x": point[0], "y": point[1], "laneId": lane_id})
            geo_origin = traci.simulation.convertGeo(0, 0)
            with self.lock:
                self.network = {"lanes": lanes, "projection": {
                    "originLongitude": geo_origin[0], "originLatitude": geo_origin[1],
                    "sumoOriginX": 0, "sumoOriginY": 0}, "cameras": cameras}
            while True:
                with self.lock:
                    if self.state == "STOPPED":
                        return
                    running = self.state == "RUNNING"
                if running:
                    traci.simulationStep()
                    current = []
                    for vehicle_id in traci.vehicle.getIDList():
                        x, y = traci.vehicle.getPosition(vehicle_id)
                        lon, lat = traci.simulation.convertGeo(x, y)
                        current.append({
                            "id": vehicle_id,
                            "x": x,
                            "y": y,
                            "latitude": lat,
                            "longitude": lon,
                            "angle": traci.vehicle.getAngle(vehicle_id),
                            "length": traci.vehicle.getLength(vehicle_id),
                            "plate": traci.vehicle.getParameter(vehicle_id, "plate"),
                            "vtype": traci.vehicle.getTypeID(vehicle_id),
                        })
                    with self.lock:
                        self.vehicles = {"time": traci.simulation.getTime(), "vehicles": current,
                            "finished": traci.simulation.getMinExpectedNumber() == 0}
                time.sleep(0.2)
        except Exception as exc:
            with self.lock:
                self.error = str(exc)[:500]
                self.state = "STOPPED"
                self._cleanup_workspace()
        finally:
            try:
                traci.close()
            except Exception as exc:
                sys.stderr.write(f"traci.close() warning: {exc}\n")
            with self.lock:
                self.network = {"lanes": [], "projection": None, "cameras": []}
                if self.state == "STOPPED":
                    self.vehicles = {"time": 0, "vehicles": [], "finished": True}

    def pause(self) -> dict[str, Any]:
        with self.lock:
            if self.state != "RUNNING":
                raise RequestError("Simulation is not running")
            self.state = "PAUSED"
            return self.status()

    def resume(self) -> dict[str, Any]:
        with self.lock:
            if self.state != "PAUSED":
                raise RequestError("Simulation is not paused")
            self.state = "RUNNING"
            return self.status()

    def stop(self) -> dict[str, Any]:
        with self.lock:
            if self.state == "PREPARING":
                raise RequestError("Wait for scenario preparation to finish before stopping")
            self._stop_locked()
            return self.status()

    def _stop_locked(self) -> None:
        self.state = "STOPPED"
        thread = self.thread
        if thread and thread.is_alive() and thread is not threading.current_thread():
            self.lock.release()
            thread.join(timeout=5)
            self.lock.acquire()
        self.thread = None
        self.network = {"lanes": [], "projection": None, "cameras": []}
        self.vehicles = {"time": 0, "vehicles": [], "finished": True}
        self._cleanup_workspace()

    def _cleanup_workspace(self) -> None:
        if self.workspace and self.workspace.is_relative_to(ROOT):
            shutil.rmtree(self.workspace, ignore_errors=True)
        self.workspace = None

    def status(self) -> dict[str, Any]:
        return {"status": self.state, "error": self.error,
                "vehicleCount": self.config["vehicleCount"] if self.config else 0,
                "cameraCount": len(self.config["cameras"]) if self.config else 0}


def _closest_point_on_polyline(
    shape: tuple[tuple[float, float], ...], target: tuple[float, float]
) -> tuple[tuple[float, float], float]:
    if not shape:
        raise RequestError("SUMO returned an empty lane geometry for a camera")
    best_point = shape[0]
    best_dist = math.dist(best_point, target)
    for start, end in zip(shape, shape[1:]):
        dx = end[0] - start[0]
        dy = end[1] - start[1]
        seg_len_sq = dx * dx + dy * dy
        t = ((target[0] - start[0]) * dx + (target[1] - start[1]) * dy) / seg_len_sq if seg_len_sq > 0 else 0.0
        t = max(0.0, min(1.0, t))
        proj = (start[0] + t * dx, start[1] + t * dy)
        dist = math.dist(proj, target)
        if dist < best_dist:
            best_dist = dist
            best_point = proj
    return best_point, best_dist


def _resolve_camera_placement(
    camera: dict[str, Any], expected_edge: str | None
) -> tuple[str, tuple[float, float]]:
    if expected_edge:
        cam_x, cam_y = traci.simulation.convertGeo(camera["longitude"], camera["latitude"], fromGeo=True)
        passenger_lanes: list[tuple[str, tuple[float, float]]] = []
        for lane_idx in range(traci.edge.getLaneNumber(expected_edge)):
            candidate_lane = f"{expected_edge}_{lane_idx}"
            allowed = traci.lane.getAllowed(candidate_lane)
            disallowed = traci.lane.getDisallowed(candidate_lane)
            if (allowed and "passenger" not in allowed) or "passenger" in disallowed:
                continue
            pt, _dist = _closest_point_on_polyline(traci.lane.getShape(candidate_lane), (cam_x, cam_y))
            passenger_lanes.append((candidate_lane, pt))
        if passenger_lanes:
            return passenger_lanes[len(passenger_lanes) // 2]
        raise RequestError(f"Camera {camera['id']} is not near a usable road")

    edge_id, position, lane_index = traci.simulation.convertRoad(
        camera["longitude"], camera["latitude"], True
    )
    if not edge_id or edge_id.startswith(":"):
        raise RequestError(f"Camera {camera['id']} is not near a usable road")
    lane_id = f"{edge_id}_{lane_index}"
    return lane_id, _point_on_polyline(traci.lane.getShape(lane_id), position)


def _point_on_polyline(shape: tuple[tuple[float, float], ...], distance: float) -> tuple[float, float]:
    if not shape:
        raise RequestError("SUMO returned an empty lane geometry for a camera")
    remaining = max(0.0, distance)
    for start, end in zip(shape, shape[1:]):
        segment = math.dist(start, end)
        if remaining <= segment:
            ratio = remaining / segment if segment > 0 else 0.0
            return start[0] + ratio * (end[0] - start[0]), start[1] + ratio * (end[1] - start[1])
        remaining -= segment
    return shape[-1]


def _geo_distance_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    latitude_delta = math.radians(lat2 - lat1)
    longitude_delta = math.radians(lon2 - lon1)
    haversine = math.sin(latitude_delta / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(longitude_delta / 2) ** 2
    return 6_371_000 * 2 * math.atan2(math.sqrt(haversine), math.sqrt(1 - haversine))

controller = SumoController()


def handler():
    class Handler(BaseHTTPRequestHandler):
        def _send(self, status: int, payload: object) -> None:
            body = json_bytes(payload)
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            route = self.path.partition("?")[0]
            if route == "/health":
                self._send(200, {"status": "UP"})
                return
            expected_token = os.environ.get("SUMO_SERVICE_TOKEN", "")
            supplied = self.headers.get("Authorization", "")
            if not valid_service_token(expected_token):
                self._send(503, {"error": "SUMO_SERVICE_TOKEN is not configured"})
                return
            if not hmac.compare_digest(supplied, f"Bearer {expected_token}"):
                self._send(401, {"error": "Unauthorized"})
            elif route == "/status":
                self._send(200, controller.status())
            elif route == "/network":
                self._send(200, controller.network)
            elif route == "/vehicles":
                self._send(200, controller.vehicles)
            else:
                self._send(404, {"error": "Not found"})

        def do_POST(self):
            try:
                expected_token = os.environ.get("SUMO_SERVICE_TOKEN", "")
                supplied = self.headers.get("Authorization", "")
                if not valid_service_token(expected_token):
                    self._send(503, {"error": "SUMO_SERVICE_TOKEN is not configured"})
                    return
                if not hmac.compare_digest(supplied, f"Bearer {expected_token}"):
                    self._send(401, {"error": "Unauthorized"})
                    return
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= MAX_BODY_BYTES:
                    raise RequestError("request body must be 1..16384 bytes")
                data = json.loads(self.rfile.read(length))
                route = self.path.partition("?")[0]
                if route == "/prepare":
                    result = controller.prepare(data)
                elif route == "/start":
                    result = controller.start()
                elif route == "/pause":
                    result = controller.pause()
                elif route == "/resume":
                    result = controller.resume()
                elif route == "/stop":
                    result = controller.stop()
                else:
                    self._send(404, {"error": "Not found"})
                    return
                self._send(200, result)
            except (RequestError, json.JSONDecodeError, ValueError) as exc:
                self._send(400, {"error": str(exc)[:500]})
            except Exception:
                self._send(500, {"error": "SUMO service failed; inspect service logs"})

        def log_message(self, _format, *_args):
            pass

    return Handler


if __name__ == "__main__":
    if not valid_service_token(os.environ.get("SUMO_SERVICE_TOKEN", "")):
        raise SystemExit("SUMO_SERVICE_TOKEN must be a non-placeholder secret of at least 32 characters")
    ThreadingHTTPServer(("0.0.0.0", 8090), handler()).serve_forever()
