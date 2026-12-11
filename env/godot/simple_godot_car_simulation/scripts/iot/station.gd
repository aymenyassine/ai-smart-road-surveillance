extends Node3D

@export var station_id: String
@onready var view: SubViewport = $CaptureView
var pending: Array[Dictionary] = []
var capturing := false

func _ready() -> void:
	view.world_3d = get_world_3d()
	$CaptureView/Camera3D.global_transform = $Mount.global_transform
	$Sensor.area_entered.connect(_on_passage)

func _on_passage(target: Area3D) -> void:
	if not target.is_in_group("iot_vehicles"):
		return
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
