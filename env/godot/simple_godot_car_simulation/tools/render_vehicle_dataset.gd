extends SceneTree

## Renders a multi-angle 256x256 JPEG dataset of the 5 real GLB vehicle variants
## in a Maarif-like environment (asphalt road, blue sky, Sun + FillLight).
##
## Usage:
##   godot --path <project> --script res://tools/render_vehicle_dataset.gd [-- <output-dir>]

const VEHICLE_SCENE := preload("res://scenes/vehicles/npc_car.tscn")
const SEDAN_GROUND_Y := -0.405

const CLASSES := [
	{"folder": "00", "variant": "berline", "label": "BMW|3 Series Sedan 2012"},
	{"folder": "01", "variant": "compacte", "label": "Volkswagen|Golf Hatchback 2012"},
	{"folder": "02", "variant": "suv", "label": "Jeep|Grand Cherokee SUV 2012"},
	{"folder": "03", "variant": "utilitaire", "label": "Mercedes-Benz|Sprinter Van 2012"},
	{"folder": "04", "variant": "break", "label": "Dodge|Caliber Wagon 2007"},
]

const ARABIC_SERIES: PackedStringArray = ["أ", "ب", "د", "ه", "و", "ط", "ح"]

const TRAIN_COUNT := 100
const VAL_COUNT := 20
const TOTAL_PER_CLASS := TRAIN_COUNT + VAL_COUNT
const VIEWPORT_SIZE := Vector2i(800, 600)
const OUTPUT_SIZE := 256
const DEFAULT_OUTPUT_DIR := "/tmp/maarif_5_vehicles_dataset"


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	if DisplayServer.get_name() == "headless":
		push_error("Cannot render pixels in headless mode. Run with a display or xvfb-run.")
		quit(2)
		return

	var args := OS.get_cmdline_user_args()
	var output_dir: String = DEFAULT_OUTPUT_DIR
	if args.size() >= 1 and not args[0].strip_edges().is_empty():
		output_dir = args[0].strip_edges().simplify_path()

	for split_name in ["train", "val"]:
		for cls in CLASSES:
			var cls_dir := output_dir.path_join(split_name).path_join(cls["folder"])
			if DirAccess.make_dir_recursive_absolute(cls_dir) != OK:
				push_error("Failed to create output directory: " + cls_dir)
				quit(2)
				return

	var viewport := SubViewport.new()
	viewport.size = VIEWPORT_SIZE
	viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
	viewport.own_world_3d = true
	viewport.msaa_3d = Viewport.MSAA_4X
	root.add_child(viewport)

	var world_env := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.57, 0.71, 0.82, 1.0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.95, 0.96, 0.98, 1.0)
	env.ambient_light_energy = 0.70
	world_env.environment = env
	viewport.add_child(world_env)

	var sun := DirectionalLight3D.new()
	sun.name = "Sun"
	sun.rotation = Vector3(-0.65, 2.54, 0.0)
	sun.light_energy = 1.25
	sun.shadow_enabled = true
	viewport.add_child(sun)

	var fill_light := DirectionalLight3D.new()
	fill_light.name = "FillLight"
	fill_light.rotation = Vector3(-0.45, -0.6, 0.0)
	fill_light.light_color = Color(0.95, 0.97, 1.0, 1.0)
	fill_light.light_energy = 0.55
	fill_light.shadow_enabled = false
	viewport.add_child(fill_light)

	var road_mat := StandardMaterial3D.new()
	road_mat.albedo_color = Color(0.16, 0.17, 0.19, 1.0)
	road_mat.roughness = 1.0

	var road_mesh := PlaneMesh.new()
	road_mesh.size = Vector2(120.0, 120.0)

	var road := MeshInstance3D.new()
	road.name = "Road"
	road.mesh = road_mesh
	road.material_override = road_mat
	road.position = Vector3.ZERO
	viewport.add_child(road)

	var camera := Camera3D.new()
	camera.fov = 48.0
	camera.near = 0.1
	camera.far = 200.0
	viewport.add_child(camera)
	camera.current = true

	var total_saved := 0

	for class_idx in range(CLASSES.size()):
		var cls: Dictionary = CLASSES[class_idx]
		var folder: String = cls["folder"]
		var variant: String = cls["variant"]
		var label: String = cls["label"]

		var car := VEHICLE_SCENE.instantiate() as Node3D
		viewport.add_child(car)
		car.position = Vector3(0.0, -SEDAN_GROUND_Y, 0.0)
		car.set_vehicle_variant(variant)

		var rng := RandomNumberGenerator.new()
		rng.seed = 20260600 + class_idx * 1009

		# Build stratified horizontal angles in [-28, +28] degrees, then shuffle deterministically.
		var angle_indices: Array[int] = []
		for i in range(TOTAL_PER_CLASS):
			angle_indices.append(i)
		for i in range(TOTAL_PER_CLASS - 1, 0, -1):
			var j := rng.randi_range(0, i)
			var tmp := angle_indices[i]
			angle_indices[i] = angle_indices[j]
			angle_indices[j] = tmp

		var car_bounds := _compute_car_world_aabb(car)
		var car_center := car_bounds.position + car_bounds.size * 0.5

		# Warmup one frame so GLB meshes, textures, and Label3D glyphs are ready.
		car.set_plate_number(_random_plate(rng))
		camera.position = Vector3(0.0, 1.8, car_bounds.size.z * 0.35 + 5.4)
		camera.look_at(car_center, Vector3.UP)
		await process_frame
		viewport.render_target_update_mode = SubViewport.UPDATE_ONCE
		await RenderingServer.frame_post_draw

		for sample_idx in range(TOTAL_PER_CLASS):
			var split_name := "train" if sample_idx < TRAIN_COUNT else "val"
			var local_idx := sample_idx if sample_idx < TRAIN_COUNT else (sample_idx - TRAIN_COUNT)

			var strat_slot := angle_indices[sample_idx]
			var t := (float(strat_slot) + rng.randf_range(0.1, 0.9)) / float(TOTAL_PER_CLASS)
			var angle_deg := lerpf(-28.0, 28.0, t)
			var angle_rad := deg_to_rad(angle_deg)

			var dist := rng.randf_range(4.0, 6.8)
			var cam_height := rng.randf_range(1.3, 2.3)
			var radial_dist := dist + car_bounds.size.z * 0.35

			camera.position = Vector3(
				sin(angle_rad) * radial_dist,
				cam_height,
				cos(angle_rad) * radial_dist
			)
			var look_target := car_center + Vector3(
				rng.randf_range(-0.12, 0.12),
				rng.randf_range(-0.08, 0.10),
				rng.randf_range(-0.10, 0.15)
			)
			camera.look_at(look_target, Vector3.UP)

			# Slight lighting & environment variations matching Maarif outdoor conditions.
			sun.rotation = Vector3(
				-0.65 + rng.randf_range(-0.18, 0.18),
				2.54 + rng.randf_range(-0.55, 0.55),
				0.0
			)
			sun.light_energy = rng.randf_range(0.95, 1.50)
			var sun_warmth := rng.randf_range(-0.04, 0.04)
			sun.light_color = Color(1.0, clampf(0.98 + sun_warmth, 0.92, 1.0), clampf(0.95 + sun_warmth * 1.5, 0.88, 1.0))

			fill_light.light_energy = rng.randf_range(0.40, 0.72)
			env.ambient_light_energy = rng.randf_range(0.55, 0.85)
			var sky_shift := rng.randf_range(-0.06, 0.06)
			env.background_color = Color(
				clampf(0.57 + sky_shift, 0.45, 0.72),
				clampf(0.71 + sky_shift, 0.58, 0.84),
				clampf(0.82 + sky_shift * 0.8, 0.70, 0.92),
				1.0
			)
			var road_shift := rng.randf_range(-0.03, 0.04)
			road_mat.albedo_color = Color(
				clampf(0.16 + road_shift, 0.11, 0.23),
				clampf(0.17 + road_shift, 0.12, 0.24),
				clampf(0.19 + road_shift, 0.14, 0.26),
				1.0
			)

			car.set_plate_number(_random_plate(rng))

			await process_frame
			viewport.render_target_update_mode = SubViewport.UPDATE_ONCE
			await RenderingServer.frame_post_draw

			var img := viewport.get_texture().get_image()
			if img == null or img.is_empty():
				push_error("Empty viewport image for %s sample %d" % [variant, sample_idx])
				quit(1)
				return

			var crop_rect := _compute_crop_rect(camera, car_bounds, img.get_size(), rng)
			var cropped := img.get_region(crop_rect)
			cropped.resize(OUTPUT_SIZE, OUTPUT_SIZE, Image.INTERPOLATE_LANCZOS)

			var filename := "%s_%03d.jpg" % [variant, local_idx]
			var out_path := output_dir.path_join(split_name).path_join(folder).path_join(filename)
			if cropped.save_jpg(out_path, 0.90) != OK:
				push_error("Failed to save JPEG: " + out_path)
				quit(1)
				return

			total_saved += 1

		print("Rendered class %s (%s -> %s): %d train + %d val" % [folder, variant, label, TRAIN_COUNT, VAL_COUNT])
		viewport.remove_child(car)
		car.queue_free()
		await process_frame

	print("DONE: %d images saved to %s" % [total_saved, output_dir])
	quit(0)


func _random_plate(rng: RandomNumberGenerator) -> String:
	var serial := rng.randi_range(10000, 99999)
	var series := ARABIC_SERIES[rng.randi_range(0, ARABIC_SERIES.size() - 1)]
	return "%05d|%s|6" % [serial, series]


func _compute_car_world_aabb(car: Node3D) -> AABB:
	var visual_root := car.get_node("VisualRoot") as Node3D
	var result := _collect_aabb(visual_root, visual_root.global_transform)
	if result["has_bounds"]:
		return result["aabb"] as AABB
	return AABB(Vector3(-0.95, 0.0, -2.3), Vector3(1.9, 1.6, 4.6))


func _collect_aabb(node: Node, xform: Transform3D) -> Dictionary:
	var has_bounds := false
	var combined := AABB()

	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		if mi.visible and mi.mesh != null:
			combined = xform * mi.mesh.get_aabb()
			has_bounds = true

	for child in node.get_children():
		if not child is Node3D:
			continue
		var child_3d := child as Node3D
		if not child_3d.visible:
			continue
		var child_res := _collect_aabb(child_3d, xform * child_3d.transform)
		if not child_res["has_bounds"]:
			continue
		if has_bounds:
			combined = combined.merge(child_res["aabb"] as AABB)
		else:
			combined = child_res["aabb"] as AABB
			has_bounds = true

	return {"has_bounds": has_bounds, "aabb": combined}


func _compute_crop_rect(camera: Camera3D, bounds: AABB, img_size: Vector2i, rng: RandomNumberGenerator) -> Rect2i:
	var p0 := bounds.position
	var s := bounds.size
	var corners: Array[Vector3] = [
		p0,
		p0 + Vector3(s.x, 0.0, 0.0),
		p0 + Vector3(0.0, s.y, 0.0),
		p0 + Vector3(0.0, 0.0, s.z),
		p0 + Vector3(s.x, s.y, 0.0),
		p0 + Vector3(s.x, 0.0, s.z),
		p0 + Vector3(0.0, s.y, s.z),
		p0 + s,
	]

	var min_x := float(img_size.x)
	var min_y := float(img_size.y)
	var max_x := 0.0
	var max_y := 0.0

	for corner in corners:
		var projected := camera.unproject_position(corner)
		min_x = minf(min_x, projected.x)
		min_y = minf(min_y, projected.y)
		max_x = maxf(max_x, projected.x)
		max_y = maxf(max_y, projected.y)

	min_x = clampf(min_x, 0.0, float(img_size.x - 1))
	min_y = clampf(min_y, 0.0, float(img_size.y - 1))
	max_x = clampf(max_x, min_x + 16.0, float(img_size.x))
	max_y = clampf(max_y, min_y + 16.0, float(img_size.y))

	var bw := max_x - min_x
	var bh := max_y - min_y
	var cx := (min_x + max_x) * 0.5
	var cy := (min_y + max_y) * 0.5

	var pad_factor := rng.randf_range(1.10, 1.24)
	var side := maxf(bw, bh) * pad_factor
	side = minf(side, float(mini(img_size.x, img_size.y)))

	cx += rng.randf_range(-0.03, 0.03) * side
	cy += rng.randf_range(-0.03, 0.03) * side

	var x0 := int(round(clampf(cx - side * 0.5, 0.0, float(img_size.x) - side)))
	var y0 := int(round(clampf(cy - side * 0.5, 0.0, float(img_size.y) - side)))
	var side_i := maxi(16, int(round(side)))
	side_i = mini(side_i, mini(img_size.x - x0, img_size.y - y0))

	return Rect2i(x0, y0, side_i, side_i)
