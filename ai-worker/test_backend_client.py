import hashlib
import json
from pathlib import Path
import unittest

from app.backend_client import (
    AlertSummaryResult,
    AuthenticationError,
    BackendClientConfig,
    BackendClientError,
    BackendDetectionClient,
    DetectionIngestionPayload,
    DetectionIngestionResult,
    KeycloakTokenProvider,
    MissingClientSecretError,
)
from maarif_demo import (
    Reading,
    build_detection_payload,
    ocr_confidence_to_unit_interval,
)


def _sample_config(**overrides) -> BackendClientConfig:
    params = {
        "keycloak_token_url": "http://keycloak.local/realms/smartroad/protocol/openid-connect/token",
        "client_id": "smartroad-ai-worker",
        "client_secret": "test-only-placeholder-secret",
        "backend_base_url": "http://backend.local:8080",
        "timeout_seconds": 5.0,
        "max_retries": 3,
        "backoff_base_seconds": 0.25,
        "token_expiry_margin_seconds": 30.0,
    }
    params.update(overrides)
    return BackendClientConfig(**params)


def _sample_payload() -> DetectionIngestionPayload:
    return DetectionIngestionPayload(
        event_id="maarif-0123456789abcdef01234567",
        camera_id="maarif-pilot",
        captured_at="2026-12-07T18:00:00Z",
        matricule_lu="48021|ب|6",
        categorie_ia="CAR",
        couleur_ia="WHITE",
        confiance_yolo=0.94,
        confiance_ocr=0.885,
        image_s3_key="detections/maarif/frame_001.jpg",
    )


def _json_bytes(data: dict) -> bytes:
    return json.dumps(data, ensure_ascii=False).encode("utf-8")


class BackendClientConfigTests(unittest.TestCase):
    def test_from_env_rejects_missing_client_secret(self):
        with self.assertRaises(MissingClientSecretError):
            BackendClientConfig.from_env({})

    def test_from_env_rejects_blank_client_secret(self):
        with self.assertRaises(MissingClientSecretError):
            BackendClientConfig.from_env({"KEYCLOAK_AI_WORKER_CLIENT_SECRET": "   "})

    def test_rejects_change_me_placeholder_client_secret(self):
        for placeholder in ("CHANGE_ME", "CHANGE_ME_SECRET", "  change_me_dev  "):
            with self.subTest(placeholder=placeholder):
                with self.assertRaises(MissingClientSecretError):
                    _sample_config(client_secret=placeholder)
                with self.assertRaises(MissingClientSecretError):
                    BackendClientConfig.from_env(
                        {"KEYCLOAK_AI_WORKER_CLIENT_SECRET": placeholder}
                    )

    def test_from_env_reads_configuration_and_hides_secret_from_repr(self):
        secret_value = "ephemeral-worker-secret-value"
        config = BackendClientConfig.from_env(
            {
                "KEYCLOAK_TOKEN_URL": "http://kc:8180/token",
                "KEYCLOAK_AI_WORKER_CLIENT_ID": "custom-worker",
                "KEYCLOAK_AI_WORKER_CLIENT_SECRET": secret_value,
                "BACKEND_BASE_URL": "http://api:8080/",
            }
        )
        self.assertEqual(config.keycloak_token_url, "http://kc:8180/token")
        self.assertEqual(config.client_id, "custom-worker")
        self.assertEqual(config.backend_base_url, "http://api:8080")
        self.assertNotIn(secret_value, repr(config))


class KeycloakTokenProviderTests(unittest.TestCase):
    def test_caches_token_and_refreshes_before_expiry_margin(self):
        now = [1000.0]
        issued = []

        def fake_transport(method, url, headers, body, timeout):
            self.assertEqual(method, "POST")
            self.assertIn("grant_type=client_credentials", body.decode("utf-8"))
            token = f"token-{len(issued) + 1}"
            issued.append(token)
            return 200, _json_bytes({"access_token": token, "expires_in": 120})

        provider = KeycloakTokenProvider(
            _sample_config(token_expiry_margin_seconds=30.0),
            transport=fake_transport,
            clock_fn=lambda: now[0],
        )

        self.assertEqual(provider.get_token(), "token-1")
        now[0] = 1089.9
        self.assertEqual(provider.get_token(), "token-1")
        self.assertEqual(len(issued), 1)

        # À 1000 + (120 - 30) = 1090.0, le jeton entre dans la marge d'expiration.
        now[0] = 1090.0
        self.assertEqual(provider.get_token(), "token-2")
        self.assertEqual(len(issued), 2)

        provider.invalidate()
        self.assertEqual(provider.get_token(), "token-3")
        self.assertEqual(len(issued), 3)

    def test_raises_authentication_error_without_leaking_secret(self):
        secret = "must-never-appear-in-error"
        config = _sample_config(client_secret=secret)

        def failing_transport(method, url, headers, body, timeout):
            return 401, b'{"error":"invalid_client"}'

        provider = KeycloakTokenProvider(config, transport=failing_transport)
        with self.assertRaises(AuthenticationError) as context:
            provider.get_token()
        self.assertNotIn(secret, str(context.exception))


class BackendDetectionClientTests(unittest.TestCase):
    def test_send_detection_returns_created_result_on_201(self):
        captured_requests = []

        def fake_transport(method, url, headers, body, timeout):
            captured_requests.append((method, url, headers, body, timeout))
            if url.endswith("/token"):
                return 200, _json_bytes({"access_token": "jwt-initial", "expires_in": 300})
            return 201, _json_bytes(
                {
                    "detectionId": 42,
                    "eventId": "maarif-0123456789abcdef01234567",
                    "cameraId": "maarif-pilot",
                    "capturedAt": "2026-12-07T18:00:00Z",
                    "matriculeLu": "48021|ب|6",
                    "duplicate": False,
                    "alert": {
                        "alertId": 7,
                        "signalementId": 12,
                        "typeAlerte": "VEHICLE_MATCH",
                        "statut": "NEW",
                        "createdAt": "2026-12-07T18:00:01Z",
                    },
                }
            )

        client = BackendDetectionClient(_sample_config(), transport=fake_transport)
        result = client.send_detection(_sample_payload())

        self.assertEqual(
            result,
            DetectionIngestionResult(
                detection_id=42,
                event_id="maarif-0123456789abcdef01234567",
                camera_id="maarif-pilot",
                captured_at="2026-12-07T18:00:00Z",
                matricule_lu="48021|ب|6",
                duplicate=False,
                alert=AlertSummaryResult(
                    alert_id=7,
                    signalement_id=12,
                    type_alerte="VEHICLE_MATCH",
                    statut="NEW",
                    created_at="2026-12-07T18:00:01Z",
                ),
            ),
        )
        _, post_url, post_headers, post_body, _ = captured_requests[1]
        self.assertEqual(post_url, "http://backend.local:8080/api/v1/internal/detections")
        self.assertEqual(post_headers["Authorization"], "Bearer jwt-initial")
        sent_json = json.loads(post_body.decode("utf-8"))
        self.assertEqual(
            sent_json,
            {
                "eventId": "maarif-0123456789abcdef01234567",
                "cameraId": "maarif-pilot",
                "capturedAt": "2026-12-07T18:00:00Z",
                "matriculeLu": "48021|ب|6",
                "categorieIa": "CAR",
                "couleurIa": "WHITE",
                "confianceYolo": 0.94,
                "confianceOcr": 0.885,
                "imageS3Key": "detections/maarif/frame_001.jpg",
                "marqueIa": None,
                "modeleIa": None,
                "confianceMarque": None,
            },
        )

    def test_payload_to_json_dict_serializes_brand_model_and_defaults(self):
        payload_with_brand = DetectionIngestionPayload(
            event_id="maarif-brand-001",
            camera_id="maarif-pilot",
            captured_at="2026-12-07T18:05:00Z",
            image_s3_key="detections/maarif/frame_002.jpg",
            marque_ia="Dacia",
            modele_ia="Logan",
            confiance_marque=0.91,
        )
        json_with_brand = payload_with_brand.to_json_dict()
        self.assertEqual(json_with_brand["marqueIa"], "Dacia")
        self.assertEqual(json_with_brand["modeleIa"], "Logan")
        self.assertEqual(json_with_brand["confianceMarque"], 0.91)

        payload_without_brand = DetectionIngestionPayload(
            event_id="maarif-brand-002",
            camera_id="maarif-pilot",
            captured_at="2026-12-07T18:06:00Z",
            image_s3_key="detections/maarif/frame_003.jpg",
        )
        self.assertIsNone(payload_without_brand.marque_ia)
        self.assertIsNone(payload_without_brand.modele_ia)
        self.assertIsNone(payload_without_brand.confiance_marque)
        json_without_brand = payload_without_brand.to_json_dict()
        self.assertIsNone(json_without_brand["marqueIa"])
        self.assertIsNone(json_without_brand["modeleIa"])
        self.assertIsNone(json_without_brand["confianceMarque"])

    def test_send_detection_marks_idempotent_replay_on_200(self):
        def fake_transport(method, url, headers, body, timeout):
            if url.endswith("/token"):
                return 200, _json_bytes({"access_token": "jwt-ok", "expires_in": 300})
            return 200, _json_bytes(
                {
                    "detectionId": 42,
                    "eventId": "maarif-0123456789abcdef01234567",
                    "cameraId": "maarif-pilot",
                    "capturedAt": "2026-12-07T18:00:00Z",
                    "matriculeLu": "48021|ب|6",
                    "duplicate": True,
                    "alert": None,
                }
            )

        client = BackendDetectionClient(_sample_config(), transport=fake_transport)
        result = client.send_detection(_sample_payload())

        self.assertTrue(result.duplicate)
        self.assertIsNone(result.alert)
        self.assertEqual(result.detection_id, 42)

    def test_retries_on_network_error_and_503_with_exponential_backoff(self):
        sleeps = []
        detection_calls = [0]

        def fake_transport(method, url, headers, body, timeout):
            if url.endswith("/token"):
                return 200, _json_bytes({"access_token": "jwt-retry", "expires_in": 300})
            detection_calls[0] += 1
            if detection_calls[0] == 1:
                raise TimeoutError("backend read timeout")
            if detection_calls[0] == 2:
                return 503, b'{"error":"service_unavailable"}'
            return 201, _json_bytes(
                {
                    "detectionId": 99,
                    "eventId": "maarif-0123456789abcdef01234567",
                    "cameraId": "maarif-pilot",
                    "capturedAt": "2026-12-07T18:00:00Z",
                    "matriculeLu": "48021|ب|6",
                    "duplicate": False,
                    "alert": None,
                }
            )

        client = BackendDetectionClient(
            _sample_config(backoff_base_seconds=0.25, max_retries=3),
            transport=fake_transport,
            sleep_fn=sleeps.append,
        )
        result = client.send_detection(_sample_payload())

        self.assertEqual(result.detection_id, 99)
        self.assertFalse(result.duplicate)
        self.assertEqual(detection_calls[0], 3)
        self.assertEqual(sleeps, [0.25, 0.5])

    def test_invalidates_token_and_retries_once_on_401(self):
        token_calls = [0]
        seen_auth_headers = []

        def fake_transport(method, url, headers, body, timeout):
            if url.endswith("/token"):
                token_calls[0] += 1
                return 200, _json_bytes(
                    {"access_token": f"jwt-{token_calls[0]}", "expires_in": 300}
                )
            seen_auth_headers.append(headers["Authorization"])
            if len(seen_auth_headers) == 1:
                return 401, b'{"error":"invalid_token"}'
            return 201, _json_bytes(
                {
                    "detectionId": 55,
                    "eventId": "maarif-0123456789abcdef01234567",
                    "cameraId": "maarif-pilot",
                    "capturedAt": "2026-12-07T18:00:00Z",
                    "matriculeLu": "48021|ب|6",
                    "duplicate": False,
                    "alert": None,
                }
            )

        client = BackendDetectionClient(
            _sample_config(max_retries=0),
            transport=fake_transport,
        )
        result = client.send_detection(_sample_payload())

        self.assertEqual(result.detection_id, 55)
        self.assertEqual(token_calls[0], 2)
        self.assertEqual(seen_auth_headers, ["Bearer jwt-1", "Bearer jwt-2"])

    def test_fails_immediately_without_retry_on_400_and_403(self):
        for status_code, response_body in (
            (400, '{"message":"validation failed"}'),
            (403, '{"message":"forbidden"}'),
        ):
            with self.subTest(status_code=status_code):
                sleeps = []
                detection_calls = [0]

                def fake_transport(method, url, headers, body, timeout):
                    if url.endswith("/token"):
                        return 200, _json_bytes(
                            {"access_token": "jwt-ok", "expires_in": 300}
                        )
                    detection_calls[0] += 1
                    return status_code, response_body.encode("utf-8")

                client = BackendDetectionClient(
                    _sample_config(max_retries=3),
                    transport=fake_transport,
                    sleep_fn=sleeps.append,
                )
                with self.assertRaises(BackendClientError) as context:
                    client.send_detection(_sample_payload())

                self.assertEqual(context.exception.status_code, status_code)
                self.assertEqual(context.exception.body, response_body)
                self.assertEqual(detection_calls[0], 1)
                self.assertEqual(sleeps, [])


class MaarifDemoPayloadTests(unittest.TestCase):
    def test_ocr_confidence_conversion_clamps_and_rounds_to_unit_interval(self):
        self.assertEqual(ocr_confidence_to_unit_interval(0.0), 0.0)
        self.assertEqual(ocr_confidence_to_unit_interval(75.5), 0.755)
        self.assertEqual(ocr_confidence_to_unit_interval(87.65432), 0.8765)
        self.assertEqual(ocr_confidence_to_unit_interval(100.0), 1.0)
        self.assertEqual(ocr_confidence_to_unit_interval(-12.0), 0.0)
        self.assertEqual(ocr_confidence_to_unit_interval(145.0), 1.0)

    def test_build_detection_payload_sets_defaults_and_normalizes_plate(self):
        image_bytes = b"fake-jpeg-bytes"
        expected_event_id = f"maarif-{hashlib.sha256(image_bytes).hexdigest()[:24]}"

        payload = build_detection_payload(
            reading=Reading("٤٨٠٢١ | ب | ٦", 82.345),
            image_path=Path("/tmp/capture_01.jpg"),
            image_bytes=image_bytes,
            captured_at="2026-12-07T18:10:00Z",
        )
        self.assertEqual(payload.event_id, expected_event_id)
        self.assertEqual(payload.camera_id, "maarif-pilot")
        self.assertEqual(payload.matricule_lu, "48021|ب|6")
        self.assertEqual(payload.confiance_ocr, 0.8235)
        self.assertEqual(payload.image_s3_key, "detections/maarif/capture_01.jpg")

    def test_build_detection_payload_sends_none_when_ocr_text_is_empty(self):
        payload = build_detection_payload(
            reading=Reading("   ", 0.0),
            image_path=Path("empty.jpg"),
            image_bytes=b"img",
        )
        self.assertIsNone(payload.matricule_lu)
        self.assertEqual(payload.confiance_ocr, 0.0)
        self.assertTrue(payload.captured_at.endswith("Z"))


if __name__ == "__main__":
    unittest.main()
