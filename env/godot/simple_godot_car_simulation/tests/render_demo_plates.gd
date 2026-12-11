extends SceneTree

## Run with a graphical renderer (or xvfb-run on Linux):
## godot --rendering-method gl_compatibility --path <project> \
##   --script res://tests/render_demo_plates.gd -- <output-directory>

const VEHICLE := preload("res://scenes/vehicles/npc_car.tscn")
const DEMO_VEHICLES := {
	"berline": "48021|ب|6",
	"compacte": "53142|أ|6",
	"suv": "62738|د|6",
	"utilitaire": "71463|ب|6",
	"break": "86325|ه|6",
}


func _initialize() -> void:
	_render_plates.call_deferred()


func _render_plates() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 1 or DisplayServer.get_name() == "headless":
		push_error("Provide one output directory and use a graphical renderer.")
		quit(2)
		return

	var output := args[0].simplify_path()
	if DirAccess.make_dir_recursive_absolute(output) != OK:
		push_error("Cannot create output directory: " + output)
		quit(2)
		return

	var viewport := SubViewport.new()
	viewport.size = Vector2i(1280, 720)
	viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
	viewport.own_world_3d = true
	root.add_child(viewport)

	var environment := WorldEnvironment.new()
	environment.environment = Environment.new()
	environment.environment.background_mode = Environment.BG_COLOR
	environment.environment.background_color = Color("4a5260")
	environment.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.environment.ambient_light_color = Color.WHITE
	environment.environment.ambient_light_energy = 0.5
	viewport.add_child(environment)

	var light := DirectionalLight3D.new()
	light.rotation_degrees = Vector3(-50, 20, 0)
	viewport.add_child(light)

	var camera := Camera3D.new()
	viewport.add_child(camera)
	camera.current = true
	camera.fov = 44
	camera.position = Vector3(0.45, 0.95, 8.25)
	camera.look_at(Vector3(0.0, 0.18, 2.4))

	for type: String in DEMO_VEHICLES:
		var car := VEHICLE.instantiate()
		viewport.add_child(car)
		car.set_vehicle_variant(type)
		var plate: String = DEMO_VEHICLES[type]
		car.set_plate_number(plate)
		var fields := plate.split("|")
		for end in ["FrontPlate", "RearPlate"]:
			var layout: Node3D = car.get_node("VisualRoot/%s/MoroccanLayout" % end)
			assert(layout.visible and layout.get_node("Serial").text == fields[0])
			assert(layout.get_node("Series").text == fields[1])
			assert(layout.get_node("District").text == fields[2])

		viewport.render_target_update_mode = SubViewport.UPDATE_ONCE
		await RenderingServer.frame_post_draw
		var image := viewport.get_texture().get_image()
		var path := output.path_join(type + ".jpg")
		if image == null or image.is_empty() or image.save_jpg(path, 0.93) != OK:
			push_error("Cannot write rendered fixture: " + path)
			quit(1)
			return
		print(path, " : ", plate)
		car.set_plate_number("PFA-001")
		assert(car.get_node("VisualRoot/FrontPlate/Number").visible)
		assert(car.get_node("VisualRoot/FrontPlate/Number").text == "PFA-001")
		viewport.remove_child(car)
		car.queue_free()
	quit()
