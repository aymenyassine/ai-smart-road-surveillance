extends Node3D

class TrackedPlate:
	var plate: Node3D
	var previous_depth: float

	func _init(front_plate: Node3D, depth: float) -> void:
		plate = front_plate
		previous_depth = depth

@export var station_id: String
## Positive values trigger on the front plate's depth along the camera axis.
@export_range(0.0, 30.0, 0.05, "or_greater", "suffix:m") var capture_distance := 0.0
@onready var view: SubViewport = $CaptureView
@onready var camera: Camera3D = $CaptureView/Camera3D
var pending: Array[Dictionary] = []
var capturing := false
var _tracked_plates: Dictionary[int, TrackedPlate] = {}

func _ready() -> void:
	view.world_3d = get_world_3d()
	camera.global_transform = $Mount.global_transform
	$Sensor.area_entered.connect(_on_passage)
	$Sensor.area_exited.connect(_on_passage_exit)
	set_physics_process(capture_distance > 0.0)

func _on_passage(target: Area3D) -> void:
	if not target.is_in_group("iot_vehicles"):
		return
	if capture_distance <= 0.0:
		_capture()
		return
	var plate := target.get_parent().get_node_or_null("VisualRoot/FrontPlate") as Node3D
	if plate != null:
		_tracked_plates[target.get_instance_id()] = TrackedPlate.new(plate, _plate_depth(plate))

func _on_passage_exit(target: Area3D) -> void:
	_tracked_plates.erase(target.get_instance_id())

func _physics_process(_delta: float) -> void:
	for target_id: int in _tracked_plates.keys():
		var tracked: TrackedPlate = _tracked_plates[target_id]
		if not is_instance_valid(tracked.plate):
			_tracked_plates.erase(target_id)
			continue
		var depth := _plate_depth(tracked.plate)
		var crossed := tracked.previous_depth > capture_distance and depth <= capture_distance
		tracked.previous_depth = depth
		if crossed and _front_plate_in_view(tracked.plate):
			_tracked_plates.erase(target_id)
			_capture()

func _plate_depth(plate: Node3D) -> float:
	return -camera.to_local(plate.global_position).z

func _front_plate_in_view(plate: Node3D) -> bool:
	var toward_camera := camera.global_position - plate.global_position
	return plate.global_basis.z.dot(toward_camera) > 0.0 and camera.is_position_in_frustum(plate.global_position)

func _capture() -> void:
	pending.append({
		"id": Crypto.new().generate_random_bytes(16).hex_encode(),
		"camera": station_id,
		"sensor": station_id + "-loop",
		"utc": Time.get_datetime_string_from_system(true) + "Z"
	})
	if capturing:
		return
	capturing = true
	view.render_target_update_mode = SubViewport.UPDATE_ONCE
	await RenderingServer.frame_post_draw
	var events := pending.duplicate()
	pending.clear()
	capturing = false
	var frame := view.get_texture().get_image()
	if frame == null or frame.is_empty():
		push_error("Capture indisponible : " + station_id)
		return
	var jpeg := frame.save_jpg_to_buffer(0.93)
	for event in events:
		get_tree().get_first_node_in_group("capture_uploader").enqueue(event, jpeg)
