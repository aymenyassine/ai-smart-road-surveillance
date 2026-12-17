extends Node3D

const VEHICLE_SCENE := preload("res://scenes/vehicles/npc_car.tscn")
const STATION_SCENE := preload("res://scenes/iot/station.tscn")
const MODEL_LENGTH := 3.86

@export var service_url := "http://127.0.0.1:8090"
@export var camera_lane := ""
@export_range(0.0, 1.0) var camera_fraction := 0.5
@export_range(0.05, 1.0) var poll_interval := 0.1

@onready var request: HTTPRequest = $SimulationRequest
@onready var status: Label = $HUD/Status
@onready var overview: Camera3D = $Overview
@onready var roads: MeshInstance3D = $Roads
@onready var ground: MeshInstance3D = $Ground
@onready var vehicle_root: Node3D = $Vehicles

var network_ready := false
var service_token := ""
var origin := Vector2.ZERO
var next_poll := 0.0
var cars: Dictionary[String, Node3D] = {}
var animations: Dictionary[String, Tween] = {}


func _ready() -> void:
	if OS.has_environment("SMARTROAD_SUMO_URL"):
		service_url = OS.get_environment("SMARTROAD_SUMO_URL")
	service_url = service_url.trim_suffix("/")
	if OS.has_environment("SMARTROAD_SUMO_TOKEN"):
		service_token = OS.get_environment("SMARTROAD_SUMO_TOKEN")
	if OS.has_environment("SMARTROAD_SUMO_CAMERA_LANE"):
		camera_lane = OS.get_environment("SMARTROAD_SUMO_CAMERA_LANE")
	if OS.has_environment("SMARTROAD_SUMO_CAMERA_FRACTION"):
		var fraction := OS.get_environment("SMARTROAD_SUMO_CAMERA_FRACTION")
		if fraction.is_valid_float():
			camera_fraction = clampf(fraction.to_float(), 0.0, 1.0)
	request.request_completed.connect(_on_response)


func _process(delta: float) -> void:
	next_poll -= delta
	if next_poll > 0.0 or request.get_http_client_status() != HTTPClient.STATUS_DISCONNECTED:
		return
	var endpoint := "/vehicles" if network_ready else "/network"
	var headers := PackedStringArray(["Authorization: Bearer " + service_token])
	if request.request(service_url + endpoint, headers) != OK:
		status.text = "SUMO inaccessible · nouvelle tentative"
		next_poll = 1.0
	else:
		next_poll = poll_interval


func _on_response(result: int, response_code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	if result != HTTPRequest.RESULT_SUCCESS or response_code != 200:
		status.text = "SUMO en attente · %s" % service_url
		next_poll = 1.0
		return
	var payload: Variant = JSON.parse_string(body.get_string_from_utf8())
	if not payload is Dictionary:
		status.text = "Réponse SUMO invalide"
		next_poll = 1.0
		return
	if not network_ready:
		network_ready = _show_network(payload.get("lanes"), payload.get("cameras", []))
		if not network_ready:
			status.text = "Réseau SUMO sans géométrie exploitable"
			next_poll = 1.0
		return
	var vehicles: Variant = payload.get("vehicles")
	if vehicles is Array:
		_update_vehicles(vehicles)
		var time: Variant = payload.get("time")
		var seconds := float(time) if _number(time) else 0.0
		var progress := "Terminée" if payload.get("finished", false) == true else "%d véhicule(s)" % cars.size()
		status.text = "Maârif · %.1f s · %s" % [seconds, progress]


func _number(value: Variant) -> bool:
	return (value is int or value is float) and is_finite(float(value))


func _world(point: Vector2, height := 0.0) -> Vector3:
	return Vector3(point.x - origin.x, height, origin.y - point.y)


func _show_network(raw_lanes: Variant, raw_cameras: Variant) -> bool:
	if not raw_lanes is Array:
		return false
	var lanes: Array[Dictionary] = []
	var minimum := Vector2(INF, INF)
	var maximum := Vector2(-INF, -INF)
	for lane: Variant in raw_lanes:
		if not lane is Dictionary or not lane.get("shape") is Array:
			continue
		var shape := PackedVector2Array()
		for coordinates: Variant in lane["shape"]:
			if coordinates is Array and coordinates.size() >= 2 and _number(coordinates[0]) and _number(coordinates[1]):
				var point := Vector2(coordinates[0], coordinates[1])
				if shape.is_empty() or shape[-1].distance_squared_to(point) > 0.0001:
					shape.append(point)
					minimum = minimum.min(point)
					maximum = maximum.max(point)
		if shape.size() >= 2:
			var raw_width: Variant = lane.get("width")
			var width := clampf(float(raw_width), 0.5, 16.0) if _number(raw_width) else 3.2
			lanes.append({"id": str(lane.get("id", "")), "shape": shape, "width": width})
	if lanes.is_empty():
		return false
	origin = (minimum + maximum) / 2.0
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	var longest := -1.0
	var selected := PackedVector2Array()
	var fallback := PackedVector2Array()
	var lane_shapes_by_id: Dictionary = {}
	for lane in lanes:
		var shape: PackedVector2Array = lane["shape"]
		var lane_id: String = lane["id"]
		if not lane_id.is_empty():
			lane_shapes_by_id[lane_id] = shape
		var length := _add_lane(surface, shape, lane["width"])
		if lane_id == camera_lane:
			selected = shape
		if length > longest:
			longest = length
			fallback = shape
	roads.mesh = surface.commit()
	var plane := PlaneMesh.new()
	plane.size = (maximum - minimum) + Vector2(50.0, 50.0)
	ground.mesh = plane
	if selected.is_empty():
		if not camera_lane.is_empty():
			push_warning("Voie caméra introuvable : %s. Une voie de repli sera utilisée." % camera_lane)
		selected = fallback
	_place_cameras(raw_cameras, lane_shapes_by_id)
	var network_span := maxf(maximum.x - minimum.x, maximum.y - minimum.y)
	var camera_distance := maxf(network_span, 40.0)
	var network_center := Vector3.ZERO
	overview.fov = 55.0
	overview.look_at_from_position(
		network_center + Vector3(camera_distance * 0.45, camera_distance, camera_distance * 0.45),
		network_center
	)
	return true


func _add_lane(surface: SurfaceTool, shape: PackedVector2Array, width: float) -> float:
	var length := 0.0
	for index in range(1, shape.size()):
		var start := _world(shape[index - 1], 0.02)
		var finish := _world(shape[index], 0.02)
		var direction := finish - start
		length += direction.length()
		var side := Vector3(-direction.z, 0.0, direction.x).normalized() * width / 2.0
		for vertex: Vector3 in [start - side, finish - side, finish + side, start - side, finish + side, start + side]:
			surface.set_normal(Vector3.UP)
			surface.add_vertex(vertex)
	return length


func _lane_yaw_at(lane_shapes_by_id: Dictionary, lane_id: String, cam_point: Vector2) -> float:
	if lane_id.is_empty() or not lane_shapes_by_id.has(lane_id):
		return 0.0
	var shape: PackedVector2Array = lane_shapes_by_id[lane_id]
	if shape.size() < 2:
		return 0.0
	var best_dist_sq := INF
	var best_dir := Vector3.ZERO
	for index in range(1, shape.size()):
		var a := shape[index - 1]
		var b := shape[index]
		var start := _world(a)
		var finish := _world(b)
		var seg_dir := Vector3(finish.x - start.x, 0.0, finish.z - start.z)
		if seg_dir.length_squared() <= 0.0001:
			continue
		var closest := Geometry2D.get_closest_point_to_segment(cam_point, a, b)
		var dist_sq := cam_point.distance_squared_to(closest)
		if dist_sq < best_dist_sq:
			best_dist_sq = dist_sq
			best_dir = seg_dir.normalized()
	if best_dir.length_squared() <= 0.0001:
		return 0.0
	return atan2(best_dir.x, best_dir.z)


func _place_cameras(raw_cameras: Variant, lane_shapes_by_id: Dictionary) -> void:
	if not raw_cameras is Array:
		return
	for value: Variant in raw_cameras:
		if not value is Dictionary or not (_number(value.get("x")) and _number(value.get("y"))):
			continue
		var station := STATION_SCENE.instantiate() as Node3D
		station.set("station_id", str(value.get("id", "camera")))
		var cam_point := Vector2(float(value["x"]), float(value["y"]))
		station.position = _world(cam_point)
		var lane_id := str(value.get("laneId", ""))
		var lane_yaw_rad := _lane_yaw_at(lane_shapes_by_id, lane_id, cam_point)
		var raw_yaw: Variant = value.get("yaw")
		var yaw_deg := float(raw_yaw) if _number(raw_yaw) else 0.0
		station.rotation.y = lane_yaw_rad
		var mount := station.get_node("Mount") as Marker3D
		var capture_camera := station.get_node("CaptureView/Camera3D") as Camera3D
		mount.position = Vector3(0.45, 1.55, 4.1)
		mount.basis = Basis.looking_at(Vector3(0.0, 0.55, 0.0) - mount.position)
		if not is_zero_approx(yaw_deg):
			mount.rotate_y(deg_to_rad(yaw_deg))
		capture_camera.fov = 44.0
		add_child(station)


func _update_vehicles(vehicles: Array) -> void:
	var active: Dictionary[String, bool] = {}
	for data: Variant in vehicles:
		if not data is Dictionary or not data.get("id") is String:
			continue
		if not (_number(data.get("x")) and _number(data.get("y")) and _number(data.get("angle"))):
			continue
		var id: String = data["id"]
		active[id] = true
		var yaw := deg_to_rad(180.0 - float(data["angle"]))
		var length := float(data["length"]) if _number(data.get("length")) else MODEL_LENGTH
		var front := _world(Vector2(data["x"], data["y"]), 0.44)
		var forward := Vector3(sin(yaw), 0.0, cos(yaw))
		var center := front - forward * length / 2.0
		var plate := str(data.get("plate", ""))
		if not cars.has(id):
			var vehicle := VEHICLE_SCENE.instantiate() as Node3D
			vehicle.position = center
			vehicle.rotation.y = yaw
			vehicle.set_meta("sumo_id", id)
			vehicle.set_meta("sumo_plate", plate)
			vehicle_root.add_child(vehicle)
			if vehicle.has_method("set_vehicle_variant"):
				vehicle.call("set_vehicle_variant", str(data.get("vtype", "")))
			vehicle.call("set_plate_number", plate)
			cars[id] = vehicle
			continue
		var car := cars[id]
		if car.get_meta("sumo_plate") != plate:
			car.set_meta("sumo_plate", plate)
			car.call("set_plate_number", plate)
		if animations.has(id):
			animations[id].kill()
		if car.position.distance_to(center) > 20.0:
			car.position = center
			car.rotation.y = yaw
			continue
		var animation := create_tween().set_parallel().set_process_mode(Tween.TWEEN_PROCESS_PHYSICS)
		animation.tween_property(car, "position", center, poll_interval)
		animation.tween_property(car, "rotation:y", lerp_angle(car.rotation.y, yaw, 1.0), poll_interval)
		animations[id] = animation
	for id in cars.keys():
		if not active.has(id):
			if animations.has(id):
				animations[id].kill()
				animations.erase(id)
			cars[id].queue_free()
			cars.erase(id)
