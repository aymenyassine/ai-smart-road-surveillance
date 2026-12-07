"""Expose read-only snapshots of a local SUMO scenario to Godot."""

import json
import math
import os
import signal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Thread

import traci


RETURN_DELAY_SECONDS = 7.0


def capture_network():
    return {
        "lanes": [
            {
                "id": lane_id,
                "width": traci.lane.getWidth(lane_id),
                "shape": traci.lane.getShape(lane_id),
            }
            for lane_id in traci.lane.getIDList()
            if not lane_id.startswith(":")
        ]
    }


def capture_vehicles(simulation_time, finished):
    vehicles = []
    for vehicle_id in traci.vehicle.getIDList():
        x, y = traci.vehicle.getPosition(vehicle_id)
        vehicles.append(
            {
                "id": vehicle_id,
                "x": x,
                "y": y,
                "angle": traci.vehicle.getAngle(vehicle_id),
                "length": traci.vehicle.getLength(vehicle_id),
                "plate": traci.vehicle.getParameter(vehicle_id, "plate"),
                "vtype": traci.vehicle.getTypeID(vehicle_id),
            }
        )
    return {"time": simulation_time, "vehicles": vehicles, "finished": finished}


def recycle_vehicles(departures):
    arrived = set(traci.simulation.getArrivedIDList())
    for vehicle_id in traci.simulation.getDepartedIDList():
        if vehicle_id not in departures and vehicle_id not in arrived:
            departures[vehicle_id] = (
                traci.vehicle.getRouteID(vehicle_id),
                traci.vehicle.getTypeID(vehicle_id),
                str(traci.vehicle.getLaneIndex(vehicle_id)),
                str(traci.vehicle.getSpeed(vehicle_id)),
                traci.vehicle.getParameter(vehicle_id, "plate"),
            )
    for vehicle_id, (route, vehicle_type, lane, speed, plate) in departures.items():
        if vehicle_id in arrived:
            departure = traci.simulation.getTime() + RETURN_DELAY_SECONDS
            traci.vehicle.add(
                vehicle_id, route, typeID=vehicle_type, depart=str(departure),
                departLane=lane, departSpeed=speed,
            )
            traci.vehicle.setParameter(vehicle_id, "plate", plate)


def json_bytes(payload):
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def request_handler(responses):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            route = self.path.partition("?")[0]
            body = responses.get(route)
            if body is None:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, _format, *_args):
            # Godot polls repeatedly. Keep service logs focused on SUMO.
            pass

    return Handler


def numeric_setting(name, default, *, allow_zero=False):
    value = float(os.environ.get(name, default))
    if not math.isfinite(value) or value < 0 or (value == 0 and not allow_zero):
        raise ValueError(f"Invalid {name}: {value}")
    return value


def main():
    config = Path(os.environ.get("SUMO_CONFIG", "/scenario/maarif.sumocfg")).resolve()
    if not config.is_file():
        raise SystemExit(f"Scenario introuvable : {config}")
    speed = numeric_setting("SUMO_SPEED", "1")
    max_seconds = numeric_setting("SUMO_MAX_SECONDS", "0", allow_zero=True)
    start_delay = numeric_setting("SUMO_START_DELAY", "5", allow_zero=True)
    continuous = os.environ.get("SUMO_CONTINUOUS", "1") == "1"
    departures = {}
    gone = Event()
    signal.signal(signal.SIGTERM, lambda *_: gone.set())
    signal.signal(signal.SIGINT, lambda *_: gone.set())

    traci.start(["sumo", "-c", str(config), "--no-step-log", "true"])
    try:
        initial_time = traci.simulation.getTime()
        step_delay = traci.simulation.getDeltaT() / speed
        responses = {
            "/health": json_bytes({"status": "UP", "scenario": config.name}),
            "/network": json_bytes(capture_network()),
            "/vehicles": json_bytes(capture_vehicles(initial_time, False)),
        }
        with ThreadingHTTPServer(("0.0.0.0", 8090), request_handler(responses)) as server:
            serving = Thread(target=server.serve_forever, daemon=True)
            serving.start()
            try:
                gone.wait(start_delay)
                while not gone.is_set():
                    traci.simulationStep()
                    simulation_time = traci.simulation.getTime()
                    limit_reached = max_seconds > 0 and simulation_time - initial_time >= max_seconds
                    if continuous and not limit_reached:
                        recycle_vehicles(departures)
                    finished = limit_reached or traci.simulation.getMinExpectedNumber() == 0
                    responses["/vehicles"] = json_bytes(
                        capture_vehicles(simulation_time, finished)
                    )
                    if finished:
                        gone.wait()
                        break
                    gone.wait(step_delay)
            finally:
                server.shutdown()
                serving.join()
    finally:
        traci.close()


if __name__ == "__main__":
    main()
