extends StaticBody3D

const VEHICLE_ASSETS_DIR := "res://assets/vehicles/"
const SEDAN_GROUND_Y := -0.405
const PLATE_Z_OFFSET := 0.02
const MIN_PLATE_HEIGHT := 0.35
const MAX_PLATE_HEIGHT := 0.65
const MAX_GLB_METALLIC := 0.25
const MIN_GLB_ROUGHNESS := 0.35
const SPRINTER_GLASS_COLOR := Color("18212b")
const SPRINTER_TIRE_COLOR := Color("191919")
const AUTO_ROTATE_ASPECT_RATIO := 1.1
const MIN_EXTENT := 0.001
const FLAT_PLANE_THICKNESS_RATIO := 0.002
const FLAT_PLANE_MIN_SPAN_RATIO := 0.25

const ARTIFACT_NAME_TOKENS: PackedStringArray = [
	"color_chart",
	"backdrop",
	"background",
	"studio",
	"shadow_plane",
	"ground_plane",
	"floor_plane",
	"skidplate",
	"hubcap_02a",
	"exhaust_tips_a",
	"lettering_s_001",
]

const SUMO_VARIANTS := {
	"berline": {
		"size": Vector3(1.81, 1.45, 4.55),
		"paint": Color("0d4db4"),
		"glb": "bmw_3_series_e90_2004-2012.glb",
		"yaw_offset_deg": 90.0,
		"plate_y_ratio": 0.32,
	},
	"compacte": {
		"size": Vector3(1.72, 1.47, 3.92),
		"paint": Color("cb2f2a"),
		"glb": "volkswagen_golf_6._a6.glb",
		"yaw_offset_deg": 0.0,
		"plate_y_ratio": 0.32,
	},
	"suv": {
		"size": Vector3(1.86, 1.70, 4.64),
		"paint": Color("e8e8e8"),
		"glb": "2013_jeep_grand_cherokee_srt8.glb",
		"yaw_offset_deg": 180.0,
		"plate_y_ratio": 0.34,
	},
	"utilitaire": {
		"size": Vector3(1.92, 1.97, 4.85),
		"paint": Color("c49029"),
		"glb": "mercedes-benz_sprinter.glb",
		"yaw_offset_deg": 0.0,
		"plate_y_ratio": 0.28,
		"plate_z_extra": 0.05,
		"albedo_scale": 0.72,
		"surface_colors": {
			# The GLB's generically named materials belong to the cab window meshes.
			"Material.001": SPRINTER_GLASS_COLOR,
			"Material.002": SPRINTER_GLASS_COLOR,
			"Material.003": SPRINTER_GLASS_COLOR,
			"Material.004": SPRINTER_GLASS_COLOR,
			"Translucent_Glass_Gray_1": SPRINTER_GLASS_COLOR,
			"Color_B02": SPRINTER_TIRE_COLOR,
		},
	},
	"break": {
		"size": Vector3(1.83, 1.51, 4.72),
		"paint": Color("3e684f"),
		"glb": "2007_dodge_caliber.glb",
		"yaw_offset_deg": 0.0,
		"plate_y_ratio": 0.32,
	},
}

static var _glb_cache: Dictionary = {}

@export var target_speed: float = 9.0
@export var acceleration_rate: float = 4.0
@export var brake_rate: float = 8.0
@export var look_ahead_distance: float = 4.0
@export var safe_follow_distance: float = 8.0
@export var hard_stop_distance: float = 3.0
@export var turn_speed_factor: float = 6.0
@export var spline_bake_interval: float = 1.5
@export var lane_offset: float = 0.0

var _current_speed: float = 0.0
var _waypoints: PackedVector3Array = []
var _route_curve: Curve3D = null
var _route_length: float = 0.0
var _path_progress: float = 0.0
var _route_initialized: bool = false

var plate_number: String

func set_plate_number(number: String) -> void:
	plate_number = number
	$VisualRoot/FrontPlate.set_number(number)
	$VisualRoot/RearPlate.set_number(number)

func set_vehicle_variant(vtype: String) -> void:
	if not SUMO_VARIANTS.has(vtype):
		return

	var variant: Dictionary = SUMO_VARIANTS[vtype]
	var scaled_size: Vector3 = _try_apply_glb_model(vtype, variant)
	if scaled_size == Vector3.ZERO:
		scaled_size = _apply_sedan_fallback(variant)

	_position_plates(scaled_size, variant)
	_update_colliders(scaled_size)

func _try_apply_glb_model(vtype: String, variant: Dictionary) -> Vector3:
	var packed := _load_vehicle_scene(vtype)
	if packed == null:
		return Vector3.ZERO

	var instance := packed.instantiate()
	if not instance is Node3D:
		if instance != null:
			instance.queue_free()
		return Vector3.ZERO

	var model := instance as Node3D
	var model_root := _reset_model_root()
	model_root.add_child(model)
	_strip_artifact_meshes(model)

	var scaled_size := _normalize_model(model, variant)
	if scaled_size == Vector3.ZERO:
		model_root.remove_child(model)
		model.queue_free()
		return Vector3.ZERO

	_clamp_standard_materials(
		model, float(variant.get("albedo_scale", 1.0)), variant.get("surface_colors", {})
	)
	($VisualRoot/BodyMesh as MeshInstance3D).visible = false
	return scaled_size

func _apply_sedan_fallback(variant: Dictionary) -> Vector3:
	_clear_model_root()
	var size: Vector3 = variant.size
	var body := $VisualRoot/BodyMesh as MeshInstance3D
	body.visible = true
	var bounds := body.mesh.get_aabb()
	body.scale = size / bounds.size
	# Preserve the original wheel contact height as the body gets taller.
	body.position.y = bounds.position.y * (1.0 - body.scale.y)

	var paint := StandardMaterial3D.new()
	paint.albedo_color = variant.paint
	paint.metallic = 0.25
	paint.roughness = 0.43
	for index in body.mesh.get_surface_count():
		var material := body.mesh.surface_get_material(index)
		if material != null and material.resource_name == "Paint":
			body.set_surface_override_material(index, paint)
	return size

func _reset_model_root() -> Node3D:
	var visual_root := $VisualRoot as Node3D
	var model_root := visual_root.get_node_or_null("ModelRoot") as Node3D
	if model_root == null:
		model_root = Node3D.new()
		model_root.name = "ModelRoot"
		visual_root.add_child(model_root)
	else:
		for child in model_root.get_children():
			model_root.remove_child(child)
			child.queue_free()
	model_root.position = Vector3(0.0, SEDAN_GROUND_Y, 0.0)
	model_root.rotation = Vector3.ZERO
	model_root.scale = Vector3.ONE
	return model_root

func _clear_model_root() -> void:
	var model_root := $VisualRoot.get_node_or_null("ModelRoot") as Node3D
	if model_root == null:
		return
	for child in model_root.get_children():
		model_root.remove_child(child)
		child.queue_free()

func _normalize_model(model: Node3D, variant: Dictionary) -> Vector3:
	model.position = Vector3.ZERO
	model.scale = Vector3.ONE
	model.rotation = Vector3(0.0, deg_to_rad(float(variant.get("yaw_offset_deg", 0.0))), 0.0)

	var bounds := _compute_hierarchy_aabb(model, model.transform)
	if not bounds.has_bounds:
		return Vector3.ZERO

	var aabb: AABB = bounds.aabb
	if aabb.size.length_squared() <= MIN_EXTENT * MIN_EXTENT:
		return Vector3.ZERO

	if aabb.size.x > aabb.size.z * AUTO_ROTATE_ASPECT_RATIO:
		model.rotate_y(PI * 0.5)
		aabb = _compute_hierarchy_aabb(model, model.transform).aabb

	var target_size: Vector3 = variant.size
	var uniform_scale: float = target_size.z / maxf(aabb.size.z, MIN_EXTENT)
	model.scale = Vector3.ONE * uniform_scale

	var scaled_aabb: AABB = _compute_hierarchy_aabb(model, model.transform).aabb
	var center_x: float = scaled_aabb.position.x + scaled_aabb.size.x * 0.5
	var center_z: float = scaled_aabb.position.z + scaled_aabb.size.z * 0.5
	model.position = Vector3(-center_x, -scaled_aabb.position.y, -center_z)
	return scaled_aabb.size

func _position_plates(scaled_size: Vector3, variant: Dictionary) -> void:
	var front_plate := $VisualRoot/FrontPlate as Node3D
	var rear_plate := $VisualRoot/RearPlate as Node3D
	var plate_y_ratio: float = float(variant.get("plate_y_ratio", 0.32))
	var front_y := SEDAN_GROUND_Y + clampf(scaled_size.y * plate_y_ratio, MIN_PLATE_HEIGHT, MAX_PLATE_HEIGHT)
	var plate_z := scaled_size.z * 0.5 + PLATE_Z_OFFSET + float(variant.get("plate_z_extra", 0.0))

	front_plate.scale = Vector3.ONE
	rear_plate.scale = Vector3.ONE
	front_plate.position = Vector3(0.0, front_y, plate_z)
	rear_plate.position = Vector3(0.0, front_y, -plate_z)

func _update_colliders(scaled_size: Vector3) -> void:
	var hull := BoxShape3D.new()
	hull.size = scaled_size
	var center_y := SEDAN_GROUND_Y + scaled_size.y * 0.5
	for collider: CollisionShape3D in [$CollisionShape3D, $PassageTarget/Shape]:
		collider.shape = hull
		collider.position.y = center_y

static func _load_vehicle_scene(vtype: String) -> PackedScene:
	if not SUMO_VARIANTS.has(vtype):
		return null
	if _glb_cache.has(vtype):
		return _glb_cache[vtype] as PackedScene

	var variant: Dictionary = SUMO_VARIANTS[vtype]
	var candidates: Array[String] = ["%s%s.glb" % [VEHICLE_ASSETS_DIR, vtype]]
	var custom_glb: String = str(variant.get("glb", ""))
	if not custom_glb.is_empty():
		candidates.push_front("%s%s" % [VEHICLE_ASSETS_DIR, custom_glb])

	var packed: PackedScene = null
	for path in candidates:
		packed = _try_load_glb_path(path)
		if packed != null:
			break

	_glb_cache[vtype] = packed
	return packed

static func _try_load_glb_path(path: String) -> PackedScene:
	if ResourceLoader.exists(path):
		var loaded := load(path)
		if loaded is PackedScene:
			return loaded as PackedScene
	if FileAccess.file_exists(path):
		return _load_glb_via_gltf_document(path)
	return null

static func _load_glb_via_gltf_document(path: String) -> PackedScene:
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	var err := doc.append_from_file(path, state)
	if err != OK:
		push_warning("Echec chargement GLB %s (code %d)" % [path, err])
		return null
	var generated := doc.generate_scene(state)
	if not generated is Node3D:
		if generated != null:
			generated.free()
		return null
	var packed := _pack_node(generated)
	generated.free()
	return packed

static func _pack_node(root: Node) -> PackedScene:
	_assign_owner_recursive(root, root)
	var packed := PackedScene.new()
	if packed.pack(root) != OK:
		return null
	return packed

static func _assign_owner_recursive(node: Node, owner_node: Node) -> void:
	for child in node.get_children():
		child.owner = owner_node
		_assign_owner_recursive(child, owner_node)

static func _compute_hierarchy_aabb(node: Node, current_transform: Transform3D) -> Dictionary:
	var has_bounds := false
	var combined := AABB()

	if node is MeshInstance3D:
		var mesh_instance := node as MeshInstance3D
		if mesh_instance.mesh != null:
			combined = current_transform * mesh_instance.mesh.get_aabb()
			has_bounds = true

	for child in node.get_children():
		if not child is Node3D:
			continue
		var child_transform := current_transform * (child as Node3D).transform
		var child_result := _compute_hierarchy_aabb(child, child_transform)
		if not child_result.has_bounds:
			continue
		if has_bounds:
			combined = combined.merge(child_result.aabb)
		else:
			combined = child_result.aabb
			has_bounds = true

	return {"has_bounds": has_bounds, "aabb": combined}

static func _strip_artifact_meshes(root: Node3D) -> void:
	_strip_named_artifacts(root)
	_strip_detached_flat_planes(root)

static func _strip_named_artifacts(node: Node) -> void:
	for child in node.get_children():
		if _is_scene_artifact(child):
			_detach_node(child)
			continue
		_strip_named_artifacts(child)

static func _is_scene_artifact(node: Node) -> bool:
	if node is Light3D or node is Camera3D:
		return true
	if _has_artifact_token(str(node.name)):
		return true
	if node is MeshInstance3D:
		return _has_artifact_material(node as MeshInstance3D)
	return false

static func _has_artifact_token(text: String) -> bool:
	var lowered: String = text.to_lower()
	for token in ARTIFACT_NAME_TOKENS:
		if lowered.contains(token):
			return true
	return false

static func _has_artifact_material(mesh_instance: MeshInstance3D) -> bool:
	if mesh_instance.mesh == null:
		return false
	for surface_idx in mesh_instance.mesh.get_surface_count():
		var material := mesh_instance.mesh.surface_get_material(surface_idx)
		if material != null and _has_artifact_token(material.resource_name):
			return true
	return false

static func _strip_detached_flat_planes(root: Node3D) -> void:
	var entries: Array[Dictionary] = []
	_collect_mesh_entries(root, Transform3D.IDENTITY, entries)
	if entries.size() < 2:
		return

	var core_aabb: AABB = _find_largest_mesh_aabb(entries)
	var core_extent: float = maxf(core_aabb.size.x, maxf(core_aabb.size.y, core_aabb.size.z))
	if core_extent <= MIN_EXTENT:
		return

	for entry in entries:
		var mesh_aabb: AABB = entry["aabb"] as AABB
		if _is_detached_flat_plane(mesh_aabb, core_aabb, core_extent):
			_detach_node(entry["node"] as Node)

static func _collect_mesh_entries(node: Node, current_transform: Transform3D, out: Array[Dictionary]) -> void:
	if node is MeshInstance3D:
		var mesh_instance := node as MeshInstance3D
		if mesh_instance.mesh != null:
			out.append({"node": mesh_instance, "aabb": current_transform * mesh_instance.mesh.get_aabb()})

	for child in node.get_children():
		if child is Node3D:
			var child_transform := current_transform * (child as Node3D).transform
			_collect_mesh_entries(child, child_transform, out)

static func _find_largest_mesh_aabb(entries: Array[Dictionary]) -> AABB:
	var best_aabb: AABB = entries[0]["aabb"] as AABB
	var best_volume: float = best_aabb.get_volume()
	for entry in entries:
		var candidate: AABB = entry["aabb"] as AABB
		var volume: float = candidate.get_volume()
		if volume > best_volume:
			best_volume = volume
			best_aabb = candidate
	return best_aabb

static func _is_detached_flat_plane(aabb: AABB, core_aabb: AABB, core_extent: float) -> bool:
	var min_axis: float = minf(aabb.size.x, minf(aabb.size.y, aabb.size.z))
	var max_axis: float = maxf(aabb.size.x, maxf(aabb.size.y, aabb.size.z))
	if max_axis < core_extent * FLAT_PLANE_MIN_SPAN_RATIO:
		return false
	if min_axis > max_axis * FLAT_PLANE_THICKNESS_RATIO:
		return false
	var center: Vector3 = aabb.position + aabb.size * 0.5
	return not core_aabb.has_point(center)

static func _detach_node(node: Node) -> void:
	var parent := node.get_parent()
	if parent != null:
		parent.remove_child(node)
	node.queue_free()

static func _clamp_standard_materials(node: Node, albedo_scale: float, surface_colors: Dictionary) -> void:
	if node is MeshInstance3D:
		_clamp_mesh_materials(node as MeshInstance3D, albedo_scale, surface_colors)
	for child in node.get_children():
		_clamp_standard_materials(child, albedo_scale, surface_colors)

static func _clamp_mesh_materials(
	mesh_instance: MeshInstance3D, albedo_scale: float, surface_colors: Dictionary
) -> void:
	if mesh_instance.mesh == null:
		return
	for surface_idx in mesh_instance.mesh.get_surface_count():
		_clamp_surface_material(mesh_instance, surface_idx, albedo_scale, surface_colors)

static func _clamp_surface_material(
	mesh_instance: MeshInstance3D, surface_idx: int, albedo_scale: float, surface_colors: Dictionary
) -> void:
	var material := mesh_instance.get_surface_override_material(surface_idx)
	if material == null:
		material = mesh_instance.mesh.surface_get_material(surface_idx)
	if not material is StandardMaterial3D:
		return
	var std_mat := material as StandardMaterial3D
	var has_surface_color := surface_colors.has(std_mat.resource_name)
	var needs_albedo := albedo_scale < 0.999
	var needs_pbr := std_mat.metallic > MAX_GLB_METALLIC or std_mat.roughness < MIN_GLB_ROUGHNESS
	if not has_surface_color and not needs_albedo and not needs_pbr:
		return
	var adjusted := std_mat.duplicate() as StandardMaterial3D
	adjusted.metallic = minf(adjusted.metallic, MAX_GLB_METALLIC)
	adjusted.roughness = maxf(adjusted.roughness, MIN_GLB_ROUGHNESS)
	if has_surface_color:
		adjusted.albedo_color = surface_colors[std_mat.resource_name]
	elif needs_albedo:
		var c := adjusted.albedo_color
		adjusted.albedo_color = Color(c.r * albedo_scale, c.g * albedo_scale, c.b * albedo_scale, c.a)
	mesh_instance.set_surface_override_material(surface_idx, adjusted)

func get_route_debug_state() -> Dictionary:
	var sample_point: Vector3 = Vector3.ZERO
	if _route_curve != null and _route_length > 0.001:
		sample_point = _route_curve.sample_baked(_path_progress, true)
	var first_point: Vector3 = Vector3.ZERO
	if _waypoints.size() > 0:
		first_point = _waypoints[0]
	return {
		"waypoint_count": _waypoints.size(),
		"route_length": _route_length,
		"route_initialized": _route_initialized,
		"has_curve": _route_curve != null,
		"first_waypoint": first_point,
		"sample_point": sample_point,
		"current_speed": _current_speed,
		"node_position": global_position
	}

func set_lane_offset(offset: float) -> void:
	lane_offset = offset

func set_waypoints(points: PackedVector3Array) -> void:
	_waypoints = points
	_build_route_curve()

func _build_route_curve() -> void:
	_route_curve = null
	_route_length = 0.0
	_path_progress = 0.0
	_route_initialized = false
	if _waypoints.size() < 2:
		return

	var curve := Curve3D.new()
	curve.closed = true
	curve.bake_interval = maxf(0.2, spline_bake_interval)

	for i in range(_waypoints.size()):
		var current: Vector3 = _waypoints[i]
		curve.add_point(current)

	_route_curve = curve
	_route_length = _route_curve.get_baked_length()

func _physics_process(delta: float) -> void:
	if _route_curve == null or _route_length <= 0.001:
		return
	if not _route_initialized:
		_path_progress = _route_curve.get_closest_offset(global_position)
		_route_initialized = true

	var lookahead_offset: float = fposmod(_path_progress + maxf(look_ahead_distance, 0.1), _route_length)
	var target_center: Vector3 = _route_curve.sample_baked(lookahead_offset, true)

	var desired_speed: float = target_speed
	var front_sensor := get_node_or_null("FrontSensor") as RayCast3D
	if front_sensor and front_sensor.is_colliding():
		var hit_distance: float = front_sensor.get_collision_point().distance_to(front_sensor.global_position)
		if hit_distance < hard_stop_distance:
			desired_speed = 0.0
		elif hit_distance < safe_follow_distance:
			desired_speed = target_speed * 0.35

	if _current_speed < desired_speed:
		_current_speed = min(desired_speed, _current_speed + acceleration_rate * delta)
	else:
		_current_speed = max(desired_speed, _current_speed - brake_rate * delta)

	var move_distance: float = _current_speed * delta
	_path_progress = fposmod(_path_progress + move_distance, _route_length)

	var path_position: Vector3 = _route_curve.sample_baked(_path_progress, true)
	var tangent_offset: float = fposmod(_path_progress + maxf(look_ahead_distance * 0.3, 0.5), _route_length)
	var tangent_target: Vector3 = _route_curve.sample_baked(tangent_offset, true)
	var travel_dir: Vector3 = tangent_target - path_position
	travel_dir.y = 0.0
	if travel_dir.length_squared() <= 0.00001:
		travel_dir = target_center - path_position
		travel_dir.y = 0.0
	var lane_target: Vector3 = target_center
	if travel_dir.length_squared() > 0.00001:
		travel_dir = travel_dir.normalized()
		# Car local axes: forward +Z, right -X, so use the mirrored lateral vector.
		var right_local: Vector3 = Vector3(-travel_dir.z, 0.0, travel_dir.x)
		path_position += right_local * lane_offset
		lane_target += right_local * lane_offset
	global_position = Vector3(path_position.x, path_position.y, path_position.z)

	var facing_delta: Vector3 = lane_target - global_position
	facing_delta.y = 0.0
	rotation.x = 0.0
	rotation.z = 0.0
	if facing_delta.length_squared() > 0.00001:
		var target_yaw: float = atan2(facing_delta.x, facing_delta.z)
		rotation.y = lerp_angle(rotation.y, target_yaw, clampf(turn_speed_factor * delta, 0.0, 1.0))
