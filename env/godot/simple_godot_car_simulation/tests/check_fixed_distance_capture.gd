extends SceneTree

## Run with a graphical renderer to exercise the station's real JPEG output.
## godot --rendering-method gl_compatibility --path <project> \
##   --script res://tests/check_fixed_distance_capture.gd

const VEHICLE := preload("res://scenes/vehicles/npc_car.tscn")
const STATION := preload("res://scenes/iot/station.tscn")
const CAPTURE_DISTANCE := 4.5
const DEPTH_TOLERANCE := 0.05


class CaptureRecorder extends Node:
	var vehicle: Node3D
	var camera: Camera3D
	var samples: Array[Dictionary] = []

	func enqueue(event: Dictionary, jpeg: PackedByteArray) -> void:
		var plate := vehicle.get_node("VisualRoot/FrontPlate") as Node3D
		samples.append({
			"id": event["id"],
			"depth": -camera.to_local(plate.global_position).z,
			"has_image": not jpeg.is_empty(),
		})


func _initialize() -> void:
	_check_captures.call_deferred()


func _check_captures() -> void:
	if DisplayServer.get_name() == "headless":
		push_error("The fixed-distance capture test requires a graphical renderer.")
		quit(2)
		return

	var station := STATION.instantiate() as Node3D
	station.set("station_id", "test-fixed-distance")
	station.set("capture_distance", CAPTURE_DISTANCE)
	var mount := station.get_node("Mount") as Marker3D
	mount.position = Vector3(0, 1.4, CAPTURE_DISTANCE)
	mount.rotation = Vector3.ZERO
	root.add_child(station)

	var recorder := CaptureRecorder.new()
	recorder.camera = station.get_node("CaptureView/Camera3D") as Camera3D
	recorder.add_to_group("capture_uploader")
	root.add_child(recorder)

	var ids: Dictionary[String, bool] = {}
	var previous_plate_offset := 0.0
	for variant in ["compacte", "utilitaire"]:
		var vehicle := VEHICLE.instantiate() as Node3D
		vehicle.position = Vector3(0, 0.44, -8)
		root.add_child(vehicle)
		vehicle.set_physics_process(false)
		vehicle.call("set_vehicle_variant", variant)
		vehicle.call("set_plate_number", "86325|ه|6")
		recorder.vehicle = vehicle
		var plate := vehicle.get_node("VisualRoot/FrontPlate") as Node3D
		var front_offset := plate.global_position.z - vehicle.global_position.z
		if is_equal_approx(front_offset, previous_plate_offset):
			push_error("Expected two different vehicle lengths.")
			quit(1)
			return
		previous_plate_offset = front_offset
		for passage in range(2):
			var count_before := recorder.samples.size()
			await _drive_through_gate(vehicle, front_offset)
			if not _check_sample(variant, passage, recorder, count_before, ids):
				quit(1)
				return
		vehicle.queue_free()
		await _settle()
	quit()


func _check_sample(
	variant: String,
	passage: int,
	recorder: CaptureRecorder,
	count_before: int,
	ids: Dictionary[String, bool],
) -> bool:
	if recorder.samples.size() != count_before + 1:
		push_error("%s should produce one capture during passage %d." % [variant, passage + 1])
		return false
	var sample: Dictionary = recorder.samples.back()
	if not sample["has_image"] or ids.has(sample["id"]):
		push_error("%s capture should contain a JPEG and a unique event ID." % variant)
		return false
	if absf(sample["depth"] - CAPTURE_DISTANCE) > DEPTH_TOLERANCE:
		push_error("%s capture depth %.3f m differs from %.2f m." % [
			variant, sample["depth"], CAPTURE_DISTANCE,
		])
		return false
	ids[sample["id"]] = true
	print("%s passage %d : %.3f m, one JPEG" % [variant, passage + 1, sample["depth"]])
	return true


func _drive_through_gate(vehicle: Node3D, front_offset: float) -> void:
	for front_z in [-3.0, -0.05, -0.025, 0.025, 0.05, -0.025, 0.025, 3.0, 8.0]:
		vehicle.position.z = front_z - front_offset
		await _settle()


func _settle() -> void:
	for _frame in range(4):
		await physics_frame
	await RenderingServer.frame_post_draw
