extends HTTPRequest

@export var endpoint := "http://127.0.0.1:8017/api/v1/detect"
const MAX_PENDING := 128
var pending: Array[Dictionary] = []
var sending := false

func _ready() -> void:
	endpoint = OS.get_environment("SMARTROAD_CAPTURE_URL") if OS.has_environment("SMARTROAD_CAPTURE_URL") else endpoint
	timeout = 6
	request_completed.connect(_completed)

func enqueue(event: Dictionary, jpeg: PackedByteArray) -> void:
	if pending.size() >= MAX_PENDING:
		push_warning("File IoT pleine, capture perdue : " + str(event.id))
		return
	pending.append({"event": event, "jpeg": jpeg})
	if not sending:
		_send_next()

func _send_next() -> void:
	if pending.is_empty():
		sending = false
		return
	sending = true
	var item := pending[0]
	var event: Dictionary = item.event
	var headers := PackedStringArray([
		"Content-Type: image/jpeg", "X-Event-ID: " + str(event.id),
		"X-Camera-ID: " + str(event.camera), "X-Sensor-ID: " + str(event.sensor),
		"X-Captured-At: " + str(event.utc)])
	if request_raw(endpoint, headers, HTTPClient.METHOD_POST, item.jpeg) != OK:
		_retry()

func _completed(result: int, code: int, _headers: PackedStringArray, _body: PackedByteArray) -> void:
	if result == RESULT_SUCCESS and code >= 200 and code < 300:
		pending.pop_front()
	elif result == RESULT_SUCCESS and code >= 400 and code < 500 and code not in [408, 429]:
		push_error("Capture rejetée : %s (HTTP %s)" % [pending[0].event.id, code])
		pending.pop_front()
	else:
		_retry()
		return
	_send_next()

func _retry() -> void:
	await get_tree().create_timer(2.0).timeout
	_send_next()
