"""Client HTTP stdlib pour l'ingestion des détections IA vers le backend Spring Boot."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
import json
import os
import threading
import time
from typing import Any
import urllib.error
import urllib.parse
import urllib.request


DEFAULT_KEYCLOAK_TOKEN_URL = (
    "http://localhost:8180/realms/smartroad/protocol/openid-connect/token"
)
DEFAULT_KEYCLOAK_CLIENT_ID = "smartroad-ai-worker"
DEFAULT_BACKEND_BASE_URL = "http://localhost:8080"
DEFAULT_TIMEOUT_SECONDS = 10.0
DEFAULT_MAX_RETRIES = 3
DEFAULT_BACKOFF_BASE_SECONDS = 0.5
DEFAULT_TOKEN_EXPIRY_MARGIN_SECONDS = 30.0
DEFAULT_TOKEN_EXPIRES_IN_SECONDS = 300.0
DETECTIONS_INTERNAL_PATH = "/api/v1/internal/detections"

HttpTransport = Callable[
    [str, str, dict[str, str], bytes, float],
    tuple[int, bytes],
]


class MissingClientSecretError(ValueError):
    """Levée lorsque KEYCLOAK_AI_WORKER_CLIENT_SECRET est absent ou vide."""


class AuthenticationError(RuntimeError):
    """Levée lors d'un échec d'acquisition de jeton OAuth2 auprès de Keycloak."""


class BackendClientError(RuntimeError):
    """Levée lors d'un échec d'envoi d'une détection vers le backend."""

    def __init__(
        self,
        message: str,
        status_code: int | None = None,
        body: str = "",
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.body = body


def urllib_http_transport(
    method: str,
    url: str,
    headers: dict[str, str],
    body: bytes,
    timeout_seconds: float,
) -> tuple[int, bytes]:
    """Implémentation stdlib du port HTTP basée sur urllib.request."""
    request = urllib.request.Request(
        url=url,
        data=body,
        headers=headers,
        method=method,
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout_seconds) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        try:
            error_body = error.read()
        finally:
            error.close()
        return error.code, error_body


@dataclass(frozen=True)
class BackendClientConfig:
    """Configuration d'authentification Keycloak et d'ingestion vers le backend."""

    keycloak_token_url: str
    client_id: str
    client_secret: str = field(repr=False)
    backend_base_url: str
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS
    max_retries: int = DEFAULT_MAX_RETRIES
    backoff_base_seconds: float = DEFAULT_BACKOFF_BASE_SECONDS
    token_expiry_margin_seconds: float = DEFAULT_TOKEN_EXPIRY_MARGIN_SECONDS

    def __post_init__(self) -> None:
        normalized_secret = self.client_secret.strip() if self.client_secret else ""
        if not normalized_secret or normalized_secret.upper().startswith("CHANGE_ME"):
            raise MissingClientSecretError(
                "KEYCLOAK_AI_WORKER_CLIENT_SECRET est obligatoire et ne peut pas être vide ni un placeholder CHANGE_ME."
            )
        if self.timeout_seconds <= 0:
            raise ValueError("timeout_seconds doit être strictement positif.")
        if self.max_retries < 0:
            raise ValueError("max_retries doit être supérieur ou égal à 0.")
        if self.backoff_base_seconds < 0:
            raise ValueError("backoff_base_seconds doit être supérieur ou égal à 0.")
        if self.token_expiry_margin_seconds < 0:
            raise ValueError(
                "token_expiry_margin_seconds doit être supérieur ou égal à 0."
            )

    @classmethod
    def from_env(
        cls,
        env: Mapping[str, str] | None = None,
    ) -> BackendClientConfig:
        """Construit la configuration depuis l'environnement sans aucun secret par défaut."""
        source = os.environ if env is None else env
        client_secret = source.get("KEYCLOAK_AI_WORKER_CLIENT_SECRET", "").strip()
        if not client_secret or client_secret.upper().startswith("CHANGE_ME"):
            raise MissingClientSecretError(
                "Variable d'environnement KEYCLOAK_AI_WORKER_CLIENT_SECRET absente, vide ou placeholder CHANGE_ME."
            )

        keycloak_token_url = (
            source.get("KEYCLOAK_TOKEN_URL", "").strip() or DEFAULT_KEYCLOAK_TOKEN_URL
        )
        client_id = (
            source.get("KEYCLOAK_AI_WORKER_CLIENT_ID", "").strip()
            or DEFAULT_KEYCLOAK_CLIENT_ID
        )
        backend_base_url = (
            source.get("BACKEND_BASE_URL", "").strip() or DEFAULT_BACKEND_BASE_URL
        ).rstrip("/")

        return cls(
            keycloak_token_url=keycloak_token_url,
            client_id=client_id,
            client_secret=client_secret,
            backend_base_url=backend_base_url,
        )


@dataclass(frozen=True)
class DetectionIngestionPayload:
    """Payload métier envoyé à POST /api/v1/internal/detections."""

    event_id: str
    camera_id: str
    captured_at: str
    image_s3_key: str
    matricule_lu: str | None = None
    categorie_ia: str | None = None
    couleur_ia: str | None = None
    confiance_yolo: float | None = None
    confiance_ocr: float | None = None
    marque_ia: str | None = None
    modele_ia: str | None = None
    confiance_marque: float | None = None

    def to_json_dict(self) -> dict[str, Any]:
        """Sérialise le payload en camelCase conforme à DetectionIngestionRequest."""
        return {
            "eventId": self.event_id,
            "cameraId": self.camera_id,
            "capturedAt": self.captured_at,
            "matriculeLu": self.matricule_lu,
            "categorieIa": self.categorie_ia,
            "couleurIa": self.couleur_ia,
            "confianceYolo": self.confiance_yolo,
            "confianceOcr": self.confiance_ocr,
            "imageS3Key": self.image_s3_key,
            "marqueIa": self.marque_ia,
            "modeleIa": self.modele_ia,
            "confianceMarque": self.confiance_marque,
        }


@dataclass(frozen=True)
class AlertSummaryResult:
    """Résumé d'alerte retourné par le backend lors de l'ingestion."""

    alert_id: int
    signalement_id: int | None
    type_alerte: str
    statut: str
    created_at: str

    @classmethod
    def from_json_dict(cls, data: Mapping[str, Any]) -> AlertSummaryResult:
        return cls(
            alert_id=int(data["alertId"]),
            signalement_id=(
                int(data["signalementId"])
                if data.get("signalementId") is not None
                else None
            ),
            type_alerte=str(data["typeAlerte"]),
            statut=str(data["statut"]),
            created_at=str(data["createdAt"]),
        )


@dataclass(frozen=True)
class DetectionIngestionResult:
    """Résultat typé de POST /api/v1/internal/detections."""

    detection_id: int
    event_id: str
    camera_id: str
    captured_at: str
    matricule_lu: str | None
    duplicate: bool
    alert: AlertSummaryResult | None

    @classmethod
    def from_json_dict(
        cls,
        data: Mapping[str, Any],
        duplicate: bool,
    ) -> DetectionIngestionResult:
        raw_alert = data.get("alert")
        alert = (
            AlertSummaryResult.from_json_dict(raw_alert)
            if isinstance(raw_alert, Mapping)
            else None
        )
        raw_plate = data.get("matriculeLu")
        return cls(
            detection_id=int(data["detectionId"]),
            event_id=str(data["eventId"]),
            camera_id=str(data["cameraId"]),
            captured_at=str(data["capturedAt"]),
            matricule_lu=str(raw_plate) if raw_plate is not None else None,
            duplicate=duplicate,
            alert=alert,
        )


class KeycloakTokenProvider:
    """Fournisseur thread-safe de jetons OAuth2 client_credentials avec cache mémoire."""

    def __init__(
        self,
        config: BackendClientConfig,
        transport: HttpTransport = urllib_http_transport,
        clock_fn: Callable[[], float] = time.monotonic,
    ) -> None:
        self._config = config
        self._transport = transport
        self._clock_fn = clock_fn
        self._lock = threading.Lock()
        self._cached_token: str | None = None
        self._expires_at: float = 0.0

    def get_token(self) -> str:
        """Retourne un jeton d'accès valide en cache ou en demande un nouveau à Keycloak."""
        with self._lock:
            now = self._clock_fn()
            if self._cached_token is not None and now < self._expires_at:
                return self._cached_token

            access_token, expires_in = self._fetch_token()
            effective_ttl = max(
                0.0,
                expires_in - self._config.token_expiry_margin_seconds,
            )
            self._cached_token = access_token
            self._expires_at = now + effective_ttl
            return access_token

    def invalidate(self) -> None:
        """Invalide immédiatement le jeton mis en cache."""
        with self._lock:
            self._cached_token = None
            self._expires_at = 0.0

    def _fetch_token(self) -> tuple[str, float]:
        form_body = urllib.parse.urlencode(
            {
                "grant_type": "client_credentials",
                "client_id": self._config.client_id,
                "client_secret": self._config.client_secret,
            }
        ).encode("utf-8")
        headers = {
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
        }
        try:
            status_code, response_body = self._transport(
                "POST",
                self._config.keycloak_token_url,
                headers,
                form_body,
                self._config.timeout_seconds,
            )
        except OSError as error:
            raise AuthenticationError(
                "Erreur réseau lors de l'authentification auprès de Keycloak."
            ) from error

        if status_code != 200:
            raise AuthenticationError(
                f"Échec d'authentification Keycloak (HTTP {status_code})."
            )

        return self._parse_token_response(response_body)

    @staticmethod
    def _parse_token_response(response_body: bytes) -> tuple[str, float]:
        try:
            payload = json.loads(response_body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as error:
            raise AuthenticationError(
                "Réponse JSON invalide reçue depuis Keycloak."
            ) from error

        if not isinstance(payload, Mapping):
            raise AuthenticationError("Format de réponse Keycloak inattendu.")

        access_token = payload.get("access_token")
        if not isinstance(access_token, str) or not access_token.strip():
            raise AuthenticationError("Champ access_token absent de la réponse Keycloak.")

        raw_expires_in = payload.get("expires_in", DEFAULT_TOKEN_EXPIRES_IN_SECONDS)
        try:
            expires_in = float(raw_expires_in)
        except (TypeError, ValueError) as error:
            raise AuthenticationError(
                "Champ expires_in invalide dans la réponse Keycloak."
            ) from error

        return access_token, expires_in


class BackendDetectionClient:
    """Client d'ingestion interne vers POST /api/v1/internal/detections."""

    def __init__(
        self,
        config: BackendClientConfig,
        token_provider: KeycloakTokenProvider | None = None,
        transport: HttpTransport = urllib_http_transport,
        sleep_fn: Callable[[float], None] = time.sleep,
    ) -> None:
        self._config = config
        self._transport = transport
        self._sleep_fn = sleep_fn
        self._token_provider = (
            token_provider
            if token_provider is not None
            else KeycloakTokenProvider(config, transport=transport)
        )
        self._endpoint_url = (
            f"{config.backend_base_url.rstrip('/')}{DETECTIONS_INTERNAL_PATH}"
        )

    def send_detection(
        self,
        payload: DetectionIngestionPayload,
    ) -> DetectionIngestionResult:
        """Envoie une détection au backend avec gestion d'idempotence, 401 et retries."""
        body_bytes = json.dumps(
            payload.to_json_dict(),
            ensure_ascii=False,
        ).encode("utf-8")
        attempt = 0
        auth_retried = False

        while True:
            status_code, response_body, network_error = self._post_once(body_bytes)
            if network_error is not None:
                if attempt < self._config.max_retries:
                    self._sleep_before_retry(attempt)
                    attempt += 1
                    continue
                raise BackendClientError(
                    f"Erreur réseau lors de l'envoi vers le backend : {network_error}"
                ) from network_error

            assert status_code is not None
            if status_code in (200, 201):
                return self._parse_ingestion_result(status_code, response_body)

            if status_code == 401 and not auth_retried:
                auth_retried = True
                self._token_provider.invalidate()
                continue

            if 500 <= status_code < 600 and attempt < self._config.max_retries:
                self._sleep_before_retry(attempt)
                attempt += 1
                continue

            response_text = response_body.decode("utf-8", errors="replace")
            raise BackendClientError(
                f"Échec d'ingestion backend (HTTP {status_code}).",
                status_code=status_code,
                body=response_text,
            )

    def _post_once(
        self,
        body_bytes: bytes,
    ) -> tuple[int | None, bytes, OSError | None]:
        token = self._token_provider.get_token()
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        try:
            status_code, response_body = self._transport(
                "POST",
                self._endpoint_url,
                headers,
                body_bytes,
                self._config.timeout_seconds,
            )
            return status_code, response_body, None
        except OSError as error:
            return None, b"", error

    def _sleep_before_retry(self, attempt: int) -> None:
        delay = self._config.backoff_base_seconds * (2**attempt)
        self._sleep_fn(delay)

    @staticmethod
    def _parse_ingestion_result(
        status_code: int,
        response_body: bytes,
    ) -> DetectionIngestionResult:
        response_text = response_body.decode("utf-8", errors="replace")
        try:
            data = json.loads(response_text)
        except json.JSONDecodeError as error:
            raise BackendClientError(
                "Réponse JSON invalide reçue depuis le backend.",
                status_code=status_code,
                body=response_text,
            ) from error

        if not isinstance(data, Mapping):
            raise BackendClientError(
                "Format de réponse backend inattendu.",
                status_code=status_code,
                body=response_text,
            )

        try:
            return DetectionIngestionResult.from_json_dict(
                data,
                duplicate=(status_code == 200),
            )
        except (KeyError, TypeError, ValueError) as error:
            raise BackendClientError(
                "Champs obligatoires absents ou invalides dans la réponse backend.",
                status_code=status_code,
                body=response_text,
            ) from error
