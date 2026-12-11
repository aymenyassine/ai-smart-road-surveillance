"""Typed configuration for the AI worker with stdlib fallback."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

_TRUTHY_VALUES: frozenset[str] = frozenset({"1", "true", "yes", "on"})
_FALSY_VALUES: frozenset[str] = frozenset({"0", "false", "no", "off"})

DEFAULT_REDIS_URL = "redis://redis:6379/0"
DEFAULT_REDIS_STREAM_KEY = "smartroad:passages"
DEFAULT_REDIS_CONSUMER_GROUP = "ai-workers"
DEFAULT_REDIS_CONSUMER_NAME = "ai-worker-1"
DEFAULT_REDIS_CLAIM_MIN_IDLE_MS = 30_000
DEFAULT_REDIS_STREAM_MAXLEN = 10_000
DEFAULT_REDIS_MAX_DELIVERY_ATTEMPTS = 5
DEFAULT_MQTT_BROKER_HOST = "mosquitto"
DEFAULT_MQTT_BROKER_PORT = 1883
DEFAULT_MQTT_TOPIC_PASSAGES = "smartroad/passages"
DEFAULT_ENABLE_MQTT_BRIDGE = False
DEFAULT_ENABLE_INGESTION_WORKER = False
DEFAULT_MINIO_ENDPOINT = "minio:9000"
DEFAULT_MINIO_BUCKET_CAPTURES = "smartroad-captures"
DEFAULT_MODELS_DIR = "/app/models"
DEFAULT_VEHICLE_MODEL_FILENAME = "vehicle_detector.onnx"
DEFAULT_PLATE_MODEL_FILENAME = "plate_detector.onnx"
DEFAULT_CLASSIFIER_MODEL_FILENAME = "vehicle_classifier.onnx"
DEFAULT_CLASSIFIER_LABELS_FILENAME = "vehicle_classifier_labels.json"
DEFAULT_ARABIC_LETTER_MODEL_FILENAME = "arabic_letter_classifier.onnx"
DEFAULT_ARABIC_LETTER_LABELS_FILENAME = "arabic_letter_classifier_labels.json"
DEFAULT_ARABIC_FALLBACK_MODEL_FILENAME = "arabic_PP-OCRv5_rec_mobile.onnx"
DEFAULT_VEHICLE_CONFIDENCE_THRESHOLD = 0.35
DEFAULT_PLATE_CONFIDENCE_THRESHOLD = 0.35
DEFAULT_CLASSIFIER_CONFIDENCE_THRESHOLD = 0.60
DEFAULT_ARABIC_LETTER_CONFIDENCE_THRESHOLD = 0.60
DEFAULT_BACKEND_BASE_URL = "http://host.docker.internal:8080"
DEFAULT_KEYCLOAK_TOKEN_URL = (
    "http://host.docker.internal:8180/realms/smartroad/protocol/openid-connect/token"
)
DEFAULT_KEYCLOAK_CLIENT_ID = "smartroad-ai-worker"
DEFAULT_FRONTEND_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"
DEFAULT_MAX_UPLOAD_BYTES = 5 * 1024 * 1024
DEFAULT_MAX_IMAGE_PIXELS = 16_777_216


def _get_env(name: str) -> str | None:
    value = os.environ.get(name)
    if value is not None:
        return value
    return os.environ.get(name.lower())


def _env_str(name: str, default: str) -> str:
    value = _get_env(name)
    return default if value is None else value


def _env_str_any(names: tuple[str, ...], default: str) -> str:
    for name in names:
        value = _get_env(name)
        if value is not None:
            return value
    return default


def _env_bool(name: str, default: bool) -> bool:
    raw = _get_env(name)
    if raw is None:
        return default
    normalized = raw.strip().lower()
    if normalized in _TRUTHY_VALUES:
        return True
    if normalized in _FALSY_VALUES:
        return False
    return default


def _env_int(name: str, default: int) -> int:
    raw = _get_env(name)
    if raw is None:
        return default
    try:
        return int(raw.strip())
    except ValueError:
        return default


def _env_int_any(names: tuple[str, ...], default: int) -> int:
    for name in names:
        raw = _get_env(name)
        if raw is None:
            continue
        try:
            return int(raw.strip())
        except ValueError:
            return default
    return default


def _env_float(name: str, default: float) -> float:
    raw = _get_env(name)
    if raw is None:
        return default
    try:
        return float(raw.strip())
    except ValueError:
        return default


def _parse_cors_origins(raw_origins: str) -> list[str]:
    origins: list[str] = []
    for item in raw_origins.split(","):
        origin = item.strip()
        if not origin or origin == "*":
            continue
        origins.append(origin)
    return origins


try:
    from pydantic import AliasChoices, Field
    from pydantic_settings import BaseSettings, SettingsConfigDict

    class Settings(BaseSettings):
        """AI worker settings backed by pydantic-settings."""

        model_config = SettingsConfigDict(
            env_file=".env",
            extra="ignore",
            case_sensitive=False,
            populate_by_name=True,
        )

        redis_url: str = Field(default=DEFAULT_REDIS_URL, repr=False)
        redis_stream_key: str = DEFAULT_REDIS_STREAM_KEY
        redis_consumer_group: str = DEFAULT_REDIS_CONSUMER_GROUP
        redis_consumer_name: str = DEFAULT_REDIS_CONSUMER_NAME
        redis_claim_min_idle_ms: int = DEFAULT_REDIS_CLAIM_MIN_IDLE_MS
        redis_stream_maxlen: int = DEFAULT_REDIS_STREAM_MAXLEN
        redis_max_delivery_attempts: int = DEFAULT_REDIS_MAX_DELIVERY_ATTEMPTS

        mqtt_broker_host: str = Field(
            default=DEFAULT_MQTT_BROKER_HOST,
            validation_alias=AliasChoices("MQTT_BROKER_HOST", "MQTT_HOST"),
        )
        mqtt_broker_port: int = Field(
            default=DEFAULT_MQTT_BROKER_PORT,
            validation_alias=AliasChoices("MQTT_BROKER_PORT", "MQTT_PORT"),
        )
        mqtt_topic_passages: str = DEFAULT_MQTT_TOPIC_PASSAGES
        enable_mqtt_bridge: bool = DEFAULT_ENABLE_MQTT_BRIDGE
        enable_ingestion_worker: bool = DEFAULT_ENABLE_INGESTION_WORKER

        minio_endpoint: str = DEFAULT_MINIO_ENDPOINT
        minio_access_key: str = ""
        minio_secret_key: str = Field(default="", repr=False)
        minio_secure: bool = False
        minio_bucket_captures: str = DEFAULT_MINIO_BUCKET_CAPTURES

        models_dir: str = DEFAULT_MODELS_DIR
        vehicle_model_filename: str = DEFAULT_VEHICLE_MODEL_FILENAME
        plate_model_filename: str = DEFAULT_PLATE_MODEL_FILENAME
        classifier_model_filename: str = DEFAULT_CLASSIFIER_MODEL_FILENAME
        classifier_labels_filename: str = DEFAULT_CLASSIFIER_LABELS_FILENAME
        arabic_letter_model_filename: str = DEFAULT_ARABIC_LETTER_MODEL_FILENAME
        arabic_letter_labels_filename: str = DEFAULT_ARABIC_LETTER_LABELS_FILENAME
        arabic_fallback_model_filename: str = DEFAULT_ARABIC_FALLBACK_MODEL_FILENAME
        vehicle_confidence_threshold: float = DEFAULT_VEHICLE_CONFIDENCE_THRESHOLD
        plate_confidence_threshold: float = DEFAULT_PLATE_CONFIDENCE_THRESHOLD
        classifier_confidence_threshold: float = DEFAULT_CLASSIFIER_CONFIDENCE_THRESHOLD
        arabic_letter_confidence_threshold: float = DEFAULT_ARABIC_LETTER_CONFIDENCE_THRESHOLD

        backend_base_url: str = DEFAULT_BACKEND_BASE_URL
        keycloak_token_url: str = DEFAULT_KEYCLOAK_TOKEN_URL
        keycloak_ai_worker_client_id: str = DEFAULT_KEYCLOAK_CLIENT_ID
        keycloak_ai_worker_client_secret: str = Field(default="", repr=False)

        frontend_origins: str = DEFAULT_FRONTEND_ORIGINS
        max_upload_bytes: int = DEFAULT_MAX_UPLOAD_BYTES
        max_image_pixels: int = DEFAULT_MAX_IMAGE_PIXELS

        @property
        def cors_origins(self) -> list[str]:
            return _parse_cors_origins(self.frontend_origins)

        @property
        def models_path(self) -> Path:
            return Path(self.models_dir)

except ImportError:

    @dataclass
    class Settings:  # type: ignore[no-redef]
        """AI worker settings using stdlib dataclass and os.environ fallback."""

        redis_url: str = field(
            default_factory=lambda: _env_str("REDIS_URL", DEFAULT_REDIS_URL),
            repr=False,
        )
        redis_stream_key: str = field(
            default_factory=lambda: _env_str(
                "REDIS_STREAM_KEY", DEFAULT_REDIS_STREAM_KEY
            )
        )
        redis_consumer_group: str = field(
            default_factory=lambda: _env_str(
                "REDIS_CONSUMER_GROUP", DEFAULT_REDIS_CONSUMER_GROUP
            )
        )
        redis_consumer_name: str = field(
            default_factory=lambda: _env_str(
                "REDIS_CONSUMER_NAME", DEFAULT_REDIS_CONSUMER_NAME
            )
        )
        redis_claim_min_idle_ms: int = field(
            default_factory=lambda: _env_int(
                "REDIS_CLAIM_MIN_IDLE_MS", DEFAULT_REDIS_CLAIM_MIN_IDLE_MS
            )
        )
        redis_stream_maxlen: int = field(
            default_factory=lambda: _env_int(
                "REDIS_STREAM_MAXLEN", DEFAULT_REDIS_STREAM_MAXLEN
            )
        )
        redis_max_delivery_attempts: int = field(
            default_factory=lambda: _env_int(
                "REDIS_MAX_DELIVERY_ATTEMPTS", DEFAULT_REDIS_MAX_DELIVERY_ATTEMPTS
            )
        )

        mqtt_broker_host: str = field(
            default_factory=lambda: _env_str_any(
                ("MQTT_BROKER_HOST", "MQTT_HOST"), DEFAULT_MQTT_BROKER_HOST
            )
        )
        mqtt_broker_port: int = field(
            default_factory=lambda: _env_int_any(
                ("MQTT_BROKER_PORT", "MQTT_PORT"), DEFAULT_MQTT_BROKER_PORT
            )
        )
        mqtt_topic_passages: str = field(
            default_factory=lambda: _env_str(
                "MQTT_TOPIC_PASSAGES", DEFAULT_MQTT_TOPIC_PASSAGES
            )
        )
        enable_mqtt_bridge: bool = field(
            default_factory=lambda: _env_bool(
                "ENABLE_MQTT_BRIDGE", DEFAULT_ENABLE_MQTT_BRIDGE
            )
        )
        enable_ingestion_worker: bool = field(
            default_factory=lambda: _env_bool(
                "ENABLE_INGESTION_WORKER", DEFAULT_ENABLE_INGESTION_WORKER
            )
        )

        minio_endpoint: str = field(
            default_factory=lambda: _env_str("MINIO_ENDPOINT", DEFAULT_MINIO_ENDPOINT)
        )
        minio_access_key: str = field(
            default_factory=lambda: _env_str("MINIO_ACCESS_KEY", "")
        )
        minio_secret_key: str = field(
            default_factory=lambda: _env_str("MINIO_SECRET_KEY", ""),
            repr=False,
        )
        minio_secure: bool = field(
            default_factory=lambda: _env_bool("MINIO_SECURE", False)
        )
        minio_bucket_captures: str = field(
            default_factory=lambda: _env_str(
                "MINIO_BUCKET_CAPTURES", DEFAULT_MINIO_BUCKET_CAPTURES
            )
        )

        models_dir: str = field(
            default_factory=lambda: _env_str("MODELS_DIR", DEFAULT_MODELS_DIR)
        )
        vehicle_model_filename: str = field(
            default_factory=lambda: _env_str(
                "VEHICLE_MODEL_FILENAME", DEFAULT_VEHICLE_MODEL_FILENAME
            )
        )
        plate_model_filename: str = field(
            default_factory=lambda: _env_str(
                "PLATE_MODEL_FILENAME", DEFAULT_PLATE_MODEL_FILENAME
            )
        )
        classifier_model_filename: str = field(
            default_factory=lambda: _env_str(
                "CLASSIFIER_MODEL_FILENAME", DEFAULT_CLASSIFIER_MODEL_FILENAME
            )
        )
        classifier_labels_filename: str = field(
            default_factory=lambda: _env_str(
                "CLASSIFIER_LABELS_FILENAME", DEFAULT_CLASSIFIER_LABELS_FILENAME
            )
        )
        arabic_letter_model_filename: str = field(
            default_factory=lambda: _env_str(
                "ARABIC_LETTER_MODEL_FILENAME", DEFAULT_ARABIC_LETTER_MODEL_FILENAME
            )
        )
        arabic_letter_labels_filename: str = field(
            default_factory=lambda: _env_str(
                "ARABIC_LETTER_LABELS_FILENAME", DEFAULT_ARABIC_LETTER_LABELS_FILENAME
            )
        )
        arabic_fallback_model_filename: str = field(
            default_factory=lambda: _env_str(
                "ARABIC_FALLBACK_MODEL_FILENAME", DEFAULT_ARABIC_FALLBACK_MODEL_FILENAME
            )
        )
        vehicle_confidence_threshold: float = field(
            default_factory=lambda: _env_float(
                "VEHICLE_CONFIDENCE_THRESHOLD",
                DEFAULT_VEHICLE_CONFIDENCE_THRESHOLD,
            )
        )
        plate_confidence_threshold: float = field(
            default_factory=lambda: _env_float(
                "PLATE_CONFIDENCE_THRESHOLD",
                DEFAULT_PLATE_CONFIDENCE_THRESHOLD,
            )
        )
        classifier_confidence_threshold: float = field(
            default_factory=lambda: _env_float(
                "CLASSIFIER_CONFIDENCE_THRESHOLD",
                DEFAULT_CLASSIFIER_CONFIDENCE_THRESHOLD,
            )
        )
        arabic_letter_confidence_threshold: float = field(
            default_factory=lambda: _env_float(
                "ARABIC_LETTER_CONFIDENCE_THRESHOLD",
                DEFAULT_ARABIC_LETTER_CONFIDENCE_THRESHOLD,
            )
        )

        backend_base_url: str = field(
            default_factory=lambda: _env_str(
                "BACKEND_BASE_URL", DEFAULT_BACKEND_BASE_URL
            )
        )
        keycloak_token_url: str = field(
            default_factory=lambda: _env_str(
                "KEYCLOAK_TOKEN_URL", DEFAULT_KEYCLOAK_TOKEN_URL
            )
        )
        keycloak_ai_worker_client_id: str = field(
            default_factory=lambda: _env_str(
                "KEYCLOAK_AI_WORKER_CLIENT_ID", DEFAULT_KEYCLOAK_CLIENT_ID
            )
        )
        keycloak_ai_worker_client_secret: str = field(
            default_factory=lambda: _env_str("KEYCLOAK_AI_WORKER_CLIENT_SECRET", ""),
            repr=False,
        )

        frontend_origins: str = field(
            default_factory=lambda: _env_str(
                "FRONTEND_ORIGINS", DEFAULT_FRONTEND_ORIGINS
            )
        )
        max_upload_bytes: int = field(
            default_factory=lambda: _env_int(
                "MAX_UPLOAD_BYTES", DEFAULT_MAX_UPLOAD_BYTES
            )
        )
        max_image_pixels: int = field(
            default_factory=lambda: _env_int(
                "MAX_IMAGE_PIXELS", DEFAULT_MAX_IMAGE_PIXELS
            )
        )

        @property
        def cors_origins(self) -> list[str]:
            return _parse_cors_origins(self.frontend_origins)

        @property
        def models_path(self) -> Path:
            return Path(self.models_dir)


def load_settings() -> Settings:
    """Create a fresh Settings instance from the current environment."""
    return Settings()


settings = load_settings()
