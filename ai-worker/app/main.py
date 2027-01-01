"""FastAPI application for the AI Smart Road Surveillance inference worker."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import threading
from time import monotonic
from typing import Any, Protocol

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from app.arabic_letter_classifier import (
    ArabicLetterClassifier,
    resolve_confined_model_path,
)
from app.backend_client import (
    AuthenticationError,
    BackendClientConfig,
    BackendClientError,
    BackendDetectionClient,
)
from app.color_estimator import ColorEstimator
from app.config import Settings, settings
from app.detector import YoloOnnxDetector
from app.minio_storage import (
    CaptureStorageError,
    CaptureStorageNotConfiguredError,
    CaptureStoragePort,
    MinioCaptureStorage,
)
from app.moroccan_ocr import MoroccanPlateOcr
from app.ocr_engine import RapidOcrEngine
from app.pipeline import (
    BackendNotConfiguredError,
    InferencePipeline,
    MAARIF_CAMERA_ID,
    InvalidJpegError,
    PipelineExecutionResult,
    resolve_captured_at,
    resolve_event_id,
    validate_identifier,
    validate_jpeg_bytes,
)
from app.vehicle_classifier import VehicleClassifier

ALLOWED_JPEG_CONTENT_TYPES: frozenset[str] = frozenset(
    {"image/jpeg", "image/jpg", "application/octet-stream"}
)
PLACEHOLDER_SECRET_PREFIX = "CHANGE_ME"
MAX_LIVE_CAMERA_IDS = 16
LIVE_CAMERA_STALE_SECONDS = 30.0
MAX_LIVE_FRAME_BYTES = 1024 * 1024
LIVE_FRAME_MIN_INTERVAL_SECONDS = 1.0


def _evict_stale_live_cameras(app_state: Any, now: float) -> None:
    """Purge frameless or stale live cameras, then evict the oldest if still at capacity."""
    latest_frames: dict[str, bytes] = app_state.latest_frames
    frame_events: dict[str, asyncio.Event] = app_state.frame_events
    last_received: dict[str, float] = app_state.live_frame_last_received

    known_camera_ids = list(latest_frames.keys() | frame_events.keys() | last_received.keys())
    for cam_id in known_camera_ids:
        received_at = last_received.get(cam_id)
        if (
            cam_id not in latest_frames
            or received_at is None
            or now - received_at > LIVE_CAMERA_STALE_SECONDS
        ):
            latest_frames.pop(cam_id, None)
            frame_events.pop(cam_id, None)
            last_received.pop(cam_id, None)

    active_camera_ids = latest_frames.keys() | frame_events.keys()
    while len(active_camera_ids) >= MAX_LIVE_CAMERA_IDS and last_received:
        oldest_cam_id = min(last_received, key=lambda cam_id: last_received[cam_id])
        latest_frames.pop(oldest_cam_id, None)
        frame_events.pop(oldest_cam_id, None)
        last_received.pop(oldest_cam_id, None)
        active_camera_ids = latest_frames.keys() | frame_events.keys()


class BackgroundServicePort(Protocol):
    """Minimal lifecycle interface shared by MQTT bridge and ingestion worker."""

    def start(self) -> None:
        ...

    def stop(self) -> None:
        ...

    @property
    def is_running(self) -> bool:
        ...


class HealthResponse(BaseModel):
    """Typed response for GET /health without exposing sensitive configuration."""

    status: str
    service: str
    vehicle_model_loaded: bool
    plate_model_loaded: bool
    classifier_model_loaded: bool
    arabic_letter_model_loaded: bool = False
    mqtt_bridge_enabled: bool = False
    ingestion_worker_enabled: bool = False


class LiveFrameResponse(BaseModel):
    """Typed acknowledgement for POST /api/v1/stream/{camera_id}/frame."""

    camera_id: str
    bytes: int


class LiveCamerasResponse(BaseModel):
    """Typed list of recently active live camera identifiers."""

    cameras: list[str]


class AnalysisResponse(BaseModel):
    """Typed AI analysis payload returned by POST /api/v1/analyze."""

    categorie_ia: str | None = None
    couleur_ia: str | None = None
    confiance_yolo: float | None = None
    matricule_lu: str | None = None
    confiance_ocr: float | None = None
    marque_ia: str | None = None
    modele_ia: str | None = None
    confiance_marque: float | None = None
    vehicle_bbox: list[int] | None = None
    plate_bbox: list[int] | None = None


class AlertSummaryResponse(BaseModel):
    """Typed summary of an alert created by the Spring Boot backend."""

    alert_id: int
    signalement_id: int | None = None
    type_alerte: str
    statut: str
    created_at: str


class BackendIngestionResponse(BaseModel):
    """Typed backend ingestion confirmation returned by POST /api/v1/analyze."""

    detection_id: int
    event_id: str
    camera_id: str
    captured_at: str
    matricule_lu: str | None = None
    duplicate: bool
    alert: AlertSummaryResponse | None = None


class AnalyzeCaptureResponse(BaseModel):
    """Typed end-to-end response for POST /api/v1/analyze."""

    event_id: str
    camera_id: str
    captured_at: str
    image_s3_key: str
    analysis: AnalysisResponse
    backend: BackendIngestionResponse | None = None


def _build_optional_backend_client(
    app_settings: Settings,
) -> BackendDetectionClient | None:
    secret = app_settings.keycloak_ai_worker_client_secret.strip()
    if not secret or secret.upper().startswith(PLACEHOLDER_SECRET_PREFIX):
        return None
    config = BackendClientConfig(
        keycloak_token_url=app_settings.keycloak_token_url,
        client_id=app_settings.keycloak_ai_worker_client_id,
        client_secret=secret,
        backend_base_url=app_settings.backend_base_url,
    )
    return BackendDetectionClient(config)


def _build_moroccan_ocr_engine(
    app_settings: Settings, ocr_engine: RapidOcrEngine
) -> MoroccanPlateOcr | None:
    letter_classifier = ArabicLetterClassifier(
        models_dir=app_settings.models_path,
        model_filename=app_settings.arabic_letter_model_filename,
        labels_filename=app_settings.arabic_letter_labels_filename,
        conf_threshold=app_settings.arabic_letter_confidence_threshold,
    )
    arabic_model = resolve_confined_model_path(
        app_settings.models_path, app_settings.arabic_fallback_model_filename
    )
    fallback_model = arabic_model if arabic_model is not None and arabic_model.is_file() else None
    if not letter_classifier.is_loaded and fallback_model is None:
        return None
    return MoroccanPlateOcr(
        arabic_model_path=fallback_model,
        recognize_digits=ocr_engine.recognize_regions,
        letter_classifier=letter_classifier if letter_classifier.is_loaded else None,
    )


def _build_default_pipeline(app_settings: Settings) -> InferencePipeline:
    detector = YoloOnnxDetector(
        models_dir=app_settings.models_path,
        vehicle_model_filename=app_settings.vehicle_model_filename,
        plate_model_filename=app_settings.plate_model_filename,
        vehicle_conf_threshold=app_settings.vehicle_confidence_threshold,
        plate_conf_threshold=app_settings.plate_confidence_threshold,
    )
    vehicle_classifier = VehicleClassifier(
        models_dir=app_settings.models_path,
        model_filename=app_settings.classifier_model_filename,
        labels_filename=app_settings.classifier_labels_filename,
        conf_threshold=app_settings.classifier_confidence_threshold,
    )
    ocr_engine = RapidOcrEngine()
    return InferencePipeline(
        detector=detector,
        color_estimator=ColorEstimator(),
        vehicle_classifier=vehicle_classifier,
        ocr_engine=ocr_engine,
        moroccan_ocr_engine=_build_moroccan_ocr_engine(app_settings, ocr_engine),
        backend_client=_build_optional_backend_client(app_settings),
        max_upload_bytes=app_settings.max_upload_bytes,
        max_image_pixels=app_settings.max_image_pixels,
    )


def _build_default_storage(app_settings: Settings) -> MinioCaptureStorage:
    return MinioCaptureStorage(
        endpoint=app_settings.minio_endpoint,
        access_key=app_settings.minio_access_key,
        secret_key=app_settings.minio_secret_key,
        bucket=app_settings.minio_bucket_captures,
        secure=app_settings.minio_secure,
    )


def _build_default_mqtt_bridge(app_settings: Settings) -> BackgroundServicePort:
    from app.mqtt_redis_bridge import MqttToRedisBridge, RedisStreamPublisher

    publisher = RedisStreamPublisher(
        app_settings.redis_url,
        stream_key=app_settings.redis_stream_key,
        maxlen=app_settings.redis_stream_maxlen,
    )
    return MqttToRedisBridge(
        app_settings.mqtt_broker_host,
        app_settings.mqtt_broker_port,
        app_settings.mqtt_topic_passages,
        publisher,
    )


def _build_default_ingestion_worker(
    app_settings: Settings,
    storage: CaptureStoragePort,
    pipeline: InferencePipeline,
    inference_lock: threading.Lock,
) -> BackgroundServicePort:
    from app.ingestion_worker import IngestionWorker, RedisStreamConsumer

    consumer = RedisStreamConsumer(app_settings.redis_url)
    return IngestionWorker(
        consumer,
        storage,
        pipeline,
        stream_key=app_settings.redis_stream_key,
        group_name=app_settings.redis_consumer_group,
        consumer_name=app_settings.redis_consumer_name,
        claim_min_idle_ms=app_settings.redis_claim_min_idle_ms,
        max_upload_bytes=app_settings.max_upload_bytes,
        max_delivery_attempts=app_settings.redis_max_delivery_attempts,
        inference_lock=inference_lock,
    )


def _validate_camera_id_or_400(camera_id: str) -> str:
    try:
        return validate_identifier(camera_id, "camera_id")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _validate_content_type_or_400(content_type: str | None) -> None:
    if not content_type:
        return
    normalized = content_type.partition(";")[0].strip().lower()
    if normalized and normalized not in ALLOWED_JPEG_CONTENT_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Content-Type invalide : image/jpeg attendu.",
        )


def _to_analyze_response(result: PipelineExecutionResult) -> AnalyzeCaptureResponse:
    analysis_dict = result.analysis.to_dict()
    backend_payload: BackendIngestionResponse | None = None
    if result.backend_result is not None:
        alert_payload: AlertSummaryResponse | None = None
        if result.backend_result.alert is not None:
            alert_payload = AlertSummaryResponse(
                alert_id=result.backend_result.alert.alert_id,
                signalement_id=result.backend_result.alert.signalement_id,
                type_alerte=result.backend_result.alert.type_alerte,
                statut=result.backend_result.alert.statut,
                created_at=result.backend_result.alert.created_at,
            )
        backend_payload = BackendIngestionResponse(
            detection_id=result.backend_result.detection_id,
            event_id=result.backend_result.event_id,
            camera_id=result.backend_result.camera_id,
            captured_at=result.backend_result.captured_at,
            matricule_lu=result.backend_result.matricule_lu,
            duplicate=result.backend_result.duplicate,
            alert=alert_payload,
        )

    return AnalyzeCaptureResponse(
        event_id=result.event_id,
        camera_id=result.camera_id,
        captured_at=result.captured_at,
        image_s3_key=result.image_s3_key,
        analysis=AnalysisResponse.model_validate(analysis_dict),
        backend=backend_payload,
    )


def create_app(
    app_settings: Settings | None = None,
    pipeline: InferencePipeline | None = None,
    capture_storage: CaptureStoragePort | None = None,
    mqtt_bridge: BackgroundServicePort | None = None,
    ingestion_worker: BackgroundServicePort | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application with injectable dependencies."""
    resolved_settings = app_settings if app_settings is not None else settings
    resolved_pipeline = (
        pipeline if pipeline is not None else _build_default_pipeline(resolved_settings)
    )
    resolved_storage = (
        capture_storage
        if capture_storage is not None
        else _build_default_storage(resolved_settings)
    )
    pipeline_thread_lock = threading.Lock()

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI) -> AsyncIterator[None]:
        active_bridge: BackgroundServicePort | None = None
        active_worker: BackgroundServicePort | None = None

        try:
            if resolved_settings.enable_mqtt_bridge or mqtt_bridge is not None:
                active_bridge = (
                    mqtt_bridge
                    if mqtt_bridge is not None
                    else _build_default_mqtt_bridge(resolved_settings)
                )
                app_instance.state.mqtt_bridge = active_bridge
                active_bridge.start()

            if (
                resolved_settings.enable_ingestion_worker
                or ingestion_worker is not None
            ):
                active_worker = (
                    ingestion_worker
                    if ingestion_worker is not None
                    else _build_default_ingestion_worker(
                        resolved_settings,
                        resolved_storage,
                        resolved_pipeline,
                        pipeline_thread_lock,
                    )
                )
                app_instance.state.ingestion_worker = active_worker
                active_worker.start()

            yield
        finally:
            if active_worker is not None:
                active_worker.stop()
            if active_bridge is not None:
                active_bridge.stop()

    application = FastAPI(
        title="AI Smart Road Surveillance — Worker IA",
        version="0.2.0",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    application.state.settings = resolved_settings
    application.state.pipeline = resolved_pipeline
    application.state.capture_storage = resolved_storage
    application.state.pipeline_thread_lock = pipeline_thread_lock
    application.state.mqtt_bridge = mqtt_bridge
    application.state.ingestion_worker = ingestion_worker
    application.state.latest_frames = {}
    application.state.frame_events = {}
    application.state.live_frame_last_received = {}

    @application.get("/health", response_model=HealthResponse)
    async def health(request: Request) -> HealthResponse:
        active_settings: Settings = request.app.state.settings
        active_pipeline: InferencePipeline = request.app.state.pipeline
        active_bridge: BackgroundServicePort | None = request.app.state.mqtt_bridge
        active_worker: BackgroundServicePort | None = request.app.state.ingestion_worker
        status = active_pipeline.model_status()
        mqtt_bridge_enabled = (
            bool(active_bridge.is_running)
            if active_bridge is not None
            else bool(active_settings.enable_mqtt_bridge)
        )
        ingestion_worker_enabled = (
            bool(active_worker.is_running)
            if active_worker is not None
            else bool(active_settings.enable_ingestion_worker)
        )
        return HealthResponse(
            status="ok",
            service="ai-worker",
            vehicle_model_loaded=status["vehicle_model_loaded"],
            plate_model_loaded=status["plate_model_loaded"],
            classifier_model_loaded=status["classifier_model_loaded"],
            arabic_letter_model_loaded=status.get("arabic_letter_model_loaded", False),
            mqtt_bridge_enabled=mqtt_bridge_enabled,
            ingestion_worker_enabled=ingestion_worker_enabled,
        )

    @application.post("/api/v1/analyze", response_model=AnalyzeCaptureResponse)
    async def analyze_capture(
        request: Request,
        file: UploadFile = File(...),
        camera_id: str = Form(MAARIF_CAMERA_ID),
        event_id: str | None = Form(None),
        captured_at: str | None = Form(None),
        send_to_backend: bool = Form(True),
    ) -> AnalyzeCaptureResponse:
        active_settings: Settings = request.app.state.settings
        active_pipeline: InferencePipeline = request.app.state.pipeline
        active_storage: CaptureStoragePort = request.app.state.capture_storage
        shared_lock: threading.Lock = request.app.state.pipeline_thread_lock

        try:
            validated_camera_id = validate_identifier(camera_id, "camera_id")
            resolved_event_id = resolve_event_id(event_id)
            resolved_captured_at = resolve_captured_at(captured_at)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        _validate_content_type_or_400(file.content_type)

        jpeg_bytes = await file.read(active_settings.max_upload_bytes + 1)
        if len(jpeg_bytes) > active_settings.max_upload_bytes:
            raise HTTPException(
                status_code=413,
                detail="Capture JPEG trop volumineuse.",
            )

        try:
            validate_jpeg_bytes(
                jpeg_bytes,
                max_bytes=active_settings.max_upload_bytes,
                max_pixels=active_settings.max_image_pixels,
            )
        except InvalidJpegError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        try:
            image_s3_key = await run_in_threadpool(
                active_storage.upload_capture,
                validated_camera_id,
                resolved_event_id,
                jpeg_bytes,
            )
        except (CaptureStorageNotConfiguredError, CaptureStorageError) as exc:
            raise HTTPException(
                status_code=503,
                detail="Service de stockage des captures indisponible.",
            ) from exc

        def _run_locked_analysis() -> PipelineExecutionResult:
            with shared_lock:
                return active_pipeline.analyze_jpeg(
                    jpeg_bytes,
                    validated_camera_id,
                    image_s3_key,
                    resolved_event_id,
                    resolved_captured_at,
                    send_to_backend,
                )

        try:
            execution_result = await run_in_threadpool(_run_locked_analysis)
        except InvalidJpegError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except BackendNotConfiguredError as exc:
            raise HTTPException(
                status_code=503,
                detail="Client backend non configuré.",
            ) from exc
        except (BackendClientError, AuthenticationError) as exc:
            raise HTTPException(
                status_code=502,
                detail="Échec de l'ingestion vers le backend.",
            ) from exc

        return _to_analyze_response(execution_result)

    @application.post(
        "/api/v1/stream/{camera_id}/frame",
        status_code=202,
        response_model=LiveFrameResponse,
    )
    async def push_live_frame(camera_id: str, request: Request) -> LiveFrameResponse:
        """Reçoit une frame JPEG depuis une caméra Godot 4 pour la rediffusion live."""
        validated_camera_id = _validate_camera_id_or_400(camera_id)
        _validate_content_type_or_400(request.headers.get("content-type"))
        active_settings: Settings = request.app.state.settings

        latest_frames: dict[str, bytes] = request.app.state.latest_frames
        frame_events: dict[str, asyncio.Event] = request.app.state.frame_events
        last_received: dict[str, float] = request.app.state.live_frame_last_received
        now = monotonic()
        previous_frame_at = last_received.get(validated_camera_id)
        if (
            previous_frame_at is not None
            and now - previous_frame_at < LIVE_FRAME_MIN_INTERVAL_SECONDS
        ):
            raise HTTPException(status_code=429, detail="Cadence du flux limitée à une image par seconde.")

        buffer = bytearray()
        async for chunk in request.stream():
            if len(buffer) + len(chunk) > min(active_settings.max_upload_bytes, MAX_LIVE_FRAME_BYTES):
                raise HTTPException(status_code=413, detail="Frame trop volumineuse.")
            buffer.extend(chunk)

        if not buffer:
            raise HTTPException(status_code=400, detail="Empty frame")

        frame_bytes = bytes(buffer)
        try:
            validate_jpeg_bytes(
                frame_bytes,
                max_bytes=active_settings.max_upload_bytes,
                max_pixels=active_settings.max_image_pixels,
            )
        except InvalidJpegError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        # Recheck after reading the body so concurrent requests cannot exceed the
        # per-camera cadence, and evict stale/oldest cameras if at capacity.
        now = monotonic()
        previous_frame_at = last_received.get(validated_camera_id)
        if (
            previous_frame_at is not None
            and now - previous_frame_at < LIVE_FRAME_MIN_INTERVAL_SECONDS
        ):
            raise HTTPException(status_code=429, detail="Cadence du flux limitée à une image par seconde.")
        known_camera_ids = latest_frames.keys() | frame_events.keys()
        if validated_camera_id not in known_camera_ids and len(known_camera_ids) >= MAX_LIVE_CAMERA_IDS:
            _evict_stale_live_cameras(request.app.state, now)

        latest_frames[validated_camera_id] = frame_bytes
        last_received[validated_camera_id] = now
        event: asyncio.Event = frame_events.setdefault(validated_camera_id, asyncio.Event())
        event.set()
        event.clear()
        return LiveFrameResponse(camera_id=validated_camera_id, bytes=len(frame_bytes))

    @application.get("/api/v1/stream", response_model=LiveCamerasResponse)
    async def list_live_cameras(request: Request) -> LiveCamerasResponse:
        """Retourne la liste triée des caméras ayant reçu une frame récemment."""
        now = monotonic()
        latest_frames: dict[str, bytes] = request.app.state.latest_frames
        last_received: dict[str, float] = request.app.state.live_frame_last_received
        active_cameras = sorted(
            cam_id
            for cam_id in latest_frames
            if (received_at := last_received.get(cam_id)) is not None
            and now - received_at <= LIVE_CAMERA_STALE_SECONDS
        )
        return LiveCamerasResponse(cameras=active_cameras)

    @application.get("/api/v1/stream/{camera_id}")
    async def mjpeg_stream(camera_id: str, request: Request) -> StreamingResponse:
        """Flux vidéo live MJPEG consommable directement dans React via <img src='...' />."""
        validated_camera_id = _validate_camera_id_or_400(camera_id)
        latest_frames: dict[str, bytes] = request.app.state.latest_frames
        frame_events: dict[str, asyncio.Event] = request.app.state.frame_events
        event: asyncio.Event = frame_events.setdefault(validated_camera_id, asyncio.Event())

        async def frame_generator() -> AsyncIterator[bytes]:
            while True:
                if await request.is_disconnected():
                    break
                frame = latest_frames.get(validated_camera_id)
                if frame:
                    yield (
                        b"--frame\r\n"
                        b"Content-Type: image/jpeg\r\n\r\n" + frame + b"\r\n"
                    )
                try:
                    await asyncio.wait_for(event.wait(), timeout=2.0)
                except asyncio.TimeoutError:
                    continue
                if await request.is_disconnected():
                    break

        return StreamingResponse(
            frame_generator(),
            media_type="multipart/x-mixed-replace; boundary=frame",
        )

    return application


app = create_app()
