extends Node3D

@export var station_id: String
@onready var view: SubViewport = $CaptureView
const LIVE_FRAME_INTERVAL_SECONDS := 1.0
const LIVE_FRAME_JPEG_QUALITY := 0.5
const MAX_LIVE_FRAME_BYTES := 1024 * 1024
const VEHICLE_COOLDOWN_SEC := 1.5
const MIN_DIRECTION_ALIGNMENT := 0.35
var pending: Array[Dictionary] = []
var capturing := false
var live_frame_request: HTTPRequest
var live_frame_url := "http://127.0.0.1:8001"
var live_frame_elapsed := 0.0
var live_frame_error_reported := false
var _last_capture_by_vehicle: Dictionary = {}

func _ready() -> void:
	view.world_3d = get_world_3d()
	view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	$CaptureView/Camera3D.global_transform = $Mount.global_transform
	$Sensor.area_entered.connect(_on_passage)
	if OS.has_environment("SMARTROAD_AI_WORKER_URL"):
		live_frame_url = OS.get_environment("SMARTROAD_AI_WORKER_URL").trim_suffix("/")
	live_frame_request = HTTPRequest.new()
	live_frame_request.timeout = 3.0
	live_frame_request.request_completed.connect(_on_live_frame_completed)
	add_child(live_frame_request)
	set_process(true)

func _process(delta: float) -> void:
	live_frame_elapsed += delta
	if live_frame_elapsed < LIVE_FRAME_INTERVAL_SECONDS:
		return
	live_frame_elapsed = 0.0
	if station_id.is_empty() or live_frame_request.get_http_client_status() != HTTPClient.STATUS_DISCONNECTED:
		return
	var image := view.get_texture().get_image()
	if image == null or image.is_empty():
		return
	var jpeg := image.save_jpg_to_buffer(LIVE_FRAME_JPEG_QUALITY)
	if jpeg.is_empty() or jpeg.size() > MAX_LIVE_FRAME_BYTES:
		if not live_frame_error_reported:
			push_warning("Image live absente ou trop volumineuse : " + station_id)
			live_frame_error_reported = true
		return
	var endpoint := "%s/api/v1/stream/%s/frame" % [live_frame_url, station_id.uri_encode()]
	var error := live_frame_request.request_raw(endpoint, ["Content-Type: image/jpeg"], HTTPClient.METHOD_POST, jpeg)
	if error != OK and not live_frame_error_reported:
		push_warning("Envoi du flux live impossible pour %s (erreur %d)" % [station_id, error])
		live_frame_error_reported = true

func _on_live_frame_completed(result: int, response_code: int, _headers: PackedStringArray, _body: PackedByteArray) -> void:
	if result == HTTPRequest.RESULT_SUCCESS and response_code == 202:
		live_frame_error_reported = false
	elif not live_frame_error_reported:
		push_warning("Récepteur du flux live indisponible pour %s (HTTP %d)" % [station_id, response_code])
		live_frame_error_reported = true

func _on_passage(target: Area3D) -> void:
	if not target.is_in_group("iot_vehicles"):
		return
	var car_forward := target.global_transform.basis.z.normalized()
	var station_forward := global_transform.basis.z.normalized()
	if car_forward.dot(station_forward) < MIN_DIRECTION_ALIGNMENT:
		return
	var now_sec := Time.get_ticks_msec() / 1000.0
	var vehicle_key := target.get_instance_id()
	if _last_capture_by_vehicle.has(vehicle_key) and (now_sec - float(_last_capture_by_vehicle[vehicle_key])) < VEHICLE_COOLDOWN_SEC:
		return
	_last_capture_by_vehicle[vehicle_key] = now_sec
	if _last_capture_by_vehicle.size() > 256:
		for key in _last_capture_by_vehicle.keys():
			if (now_sec - float(_last_capture_by_vehicle[key])) >= VEHICLE_COOLDOWN_SEC:
				_last_capture_by_vehicle.erase(key)
	var camera := $CaptureView/Camera3D as Camera3D
	var mount := $Mount as Marker3D
	camera.global_position = mount.global_position
	var focus_point := target.global_position + car_forward * 1.4 + Vector3.UP * 0.55
	var to_target := focus_point - camera.global_position
	var mount_forward := -mount.global_basis.z
	if to_target.length_squared() > 0.01 and to_target.dot(mount_forward) > 0.0:
		camera.look_at(focus_point, Vector3.UP)
	else:
		camera.global_transform = mount.global_transform
	pending.append({
		"id": Crypto.new().generate_random_bytes(16).hex_encode(),
		"camera": station_id,
		"sensor": station_id + "-loop",
		"utc": Time.get_datetime_string_from_system(true) + "Z"
	})
	if capturing:
		return
	capturing = true
	await RenderingServer.frame_post_draw
	var events := pending.duplicate()
	pending.clear()
	capturing = false
	var frame := view.get_texture().get_image()
	camera.global_transform = mount.global_transform
	if frame == null or frame.is_empty():
		push_error("Capture indisponible : " + station_id)
		return
	var jpeg := frame.save_jpg_to_buffer(0.93)
	for event in events:
		get_tree().get_first_node_in_group("capture_uploader").enqueue(event, jpeg)
