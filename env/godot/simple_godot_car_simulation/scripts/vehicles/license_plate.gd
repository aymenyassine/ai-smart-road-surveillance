extends MeshInstance3D


func set_number(number: String) -> void:
	var fields := number.split("|")
	var segmented := fields.size() == 3
	$Number.visible = not segmented
	$MoroccanLayout.visible = segmented
	if not segmented:
		$Number.text = number
		return

	# Separate labels keep the visual order stable across bidirectional text engines.
	$MoroccanLayout/Serial.text = fields[0].strip_edges()
	$MoroccanLayout/Series.text = fields[1].strip_edges()
	$MoroccanLayout/District.text = fields[2].strip_edges()
