from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    redis_host: str = "localhost"
    redis_port: int = 6379
    redis_stream_key: str = "smartroad:passages"
    redis_consumer_group: str = "ai-workers"

    minio_endpoint: str = "localhost:9000"
    minio_access_key: str = "minioadmin"
    minio_secret_key: str = "minioadmin_dev_pwd"
    minio_bucket_captures: str = "smartroad-captures"

    mqtt_host: str = "localhost"
    mqtt_port: int = 1883

    backend_internal_url: str = "http://localhost:8080/api/v1/internal/detections"
    ocr_confidence_threshold: float = 0.75

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
