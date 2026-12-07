package com.smartroad.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartroad.config.SecurityConfig;
import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;
import com.smartroad.dto.AlertSummaryResponse;
import com.smartroad.dto.DetectionIngestionRequest;
import com.smartroad.dto.DetectionIngestionResponse;
import com.smartroad.exception.CameraNotFoundException;
import com.smartroad.exception.GlobalExceptionHandler;
import com.smartroad.security.SmartRoadRole;
import com.smartroad.service.DetectionIngestionService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = InternalDetectionController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = {
        "smartroad.security.issuer-uri=http://localhost:8180/realms/smartroad",
        "smartroad.security.jwk-set-uri=http://localhost:8180/realms/smartroad/protocol/openid-connect/certs",
        "smartroad.security.expected-audience=smartroad-api",
        "smartroad.security.allowed-origins=http://localhost:5173"
})
class InternalDetectionControllerTest {

    private static final String ENDPOINT = "/api/v1/internal/detections";
    private static final String SMARTROAD_ISSUER = "http://localhost:8180/realms/smartroad";
    private static final Instant CAPTURED_AT = Instant.parse("2026-04-20T10:15:30Z");
    private static final Instant ALERT_CREATED_AT = Instant.parse("2026-04-20T10:15:31Z");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private DetectionIngestionService detectionIngestionService;

    @Test
    void ingestWithoutTokenReturnsUnauthorized() throws Exception {
        DetectionIngestionRequest request = buildValidRequest("evt-unauth-001", "cam-casa-01", "48021|ب|6");

        mockMvc.perform(post(ENDPOINT)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isUnauthorized());

        verifyNoInteractions(detectionIngestionService);
    }

    @Test
    void ingestWithHumanAdminTokenReturnsForbidden() throws Exception {
        Jwt adminJwt = buildJwt("admin1", List.of(SmartRoadRole.ADMIN.name()), "smartroad-web");
        when(jwtDecoder.decode("admin-token")).thenReturn(adminJwt);
        DetectionIngestionRequest request = buildValidRequest("evt-admin-001", "cam-casa-01", "48021|ب|6");

        mockMvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isForbidden());

        verifyNoInteractions(detectionIngestionService);
    }

    @Test
    void ingestWithHumanOperatorTokenReturnsForbidden() throws Exception {
        Jwt operatorJwt = buildJwt("operator1", List.of(SmartRoadRole.OPERATOR.name()), "smartroad-web");
        when(jwtDecoder.decode("operator-token")).thenReturn(operatorJwt);
        DetectionIngestionRequest request = buildValidRequest("evt-operator-001", "cam-casa-01", "48021|ب|6");

        mockMvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer operator-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isForbidden());

        verifyNoInteractions(detectionIngestionService);
    }

    @Test
    void ingestWithWorkerTokenAndNewDetectionReturnsCreatedWithVehicleMatchAlert() throws Exception {
        mockWorkerJwt("worker-token");
        DetectionIngestionRequest request = buildValidRequest("evt-match-001", "cam-casa-01", "48021|ب|6");
        DetectionIngestionResponse serviceResponse = new DetectionIngestionResponse(
                101L,
                "evt-match-001",
                "cam-casa-01",
                CAPTURED_AT,
                "48021|ب|6",
                false,
                new AlertSummaryResponse(501L, 42L, AlertType.VEHICLE_MATCH, AlertStatus.NEW, ALERT_CREATED_AT)
        );
        when(detectionIngestionService.ingest(any(DetectionIngestionRequest.class))).thenReturn(serviceResponse);

        mockMvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer worker-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.detectionId").value(101))
                .andExpect(jsonPath("$.eventId").value("evt-match-001"))
                .andExpect(jsonPath("$.matriculeLu").value("48021|ب|6"))
                .andExpect(jsonPath("$.duplicate").value(false))
                .andExpect(jsonPath("$.alert.alertId").value(501))
                .andExpect(jsonPath("$.alert.typeAlerte").value(AlertType.VEHICLE_MATCH.name()))
                .andExpect(jsonPath("$.alert.statut").value(AlertStatus.NEW.name()));
    }

    @Test
    void ingestWithWorkerTokenAndDuplicateDetectionReturnsOk() throws Exception {
        mockWorkerJwt("worker-token");
        DetectionIngestionRequest request = buildValidRequest("evt-dup-001", "cam-casa-01", "48021|ب|6");
        DetectionIngestionResponse serviceResponse = new DetectionIngestionResponse(
                101L,
                "evt-dup-001",
                "cam-casa-01",
                CAPTURED_AT,
                "48021|ب|6",
                true,
                new AlertSummaryResponse(501L, 42L, AlertType.VEHICLE_MATCH, AlertStatus.NEW, ALERT_CREATED_AT)
        );
        when(detectionIngestionService.ingest(any(DetectionIngestionRequest.class))).thenReturn(serviceResponse);

        mockMvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer worker-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.detectionId").value(101))
                .andExpect(jsonPath("$.duplicate").value(true));
    }

    @Test
    void ingestWithWorkerTokenAndInvalidPayloadReturnsBadRequestWithFieldErrors() throws Exception {
        mockWorkerJwt("worker-token");
        DetectionIngestionRequest invalidRequest = new DetectionIngestionRequest(
                "",
                "cam-casa-01",
                CAPTURED_AT,
                "48021|ب|6",
                "car",
                "white",
                0.92,
                1.5,
                "detections/2026/04/20/invalid.jpg"
        );

        mockMvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer worker-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRequest)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.path").value(ENDPOINT))
                .andExpect(jsonPath("$.fieldErrors.length()").value(2))
                .andExpect(jsonPath("$.fieldErrors[*].field", containsInAnyOrder("eventId", "confianceOcr")));

        verifyNoInteractions(detectionIngestionService);
    }

    @Test
    void ingestWithWorkerTokenAndUnknownCameraReturnsNotFound() throws Exception {
        mockWorkerJwt("worker-token");
        DetectionIngestionRequest request = buildValidRequest("evt-unknown-cam", "cam-inconnue", "48021|ب|6");
        when(detectionIngestionService.ingest(any(DetectionIngestionRequest.class)))
                .thenThrow(new CameraNotFoundException("cam-inconnue"));

        mockMvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer worker-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.message").value("Caméra introuvable : cam-inconnue"))
                .andExpect(jsonPath("$.path").value(ENDPOINT))
                .andExpect(jsonPath("$.fieldErrors").isArray())
                .andExpect(jsonPath("$.fieldErrors.length()").value(0));
    }

    @Test
    void ingestWithFullBrandModelJsonReturnsCreatedAndPassesFieldsToService() throws Exception {
        mockWorkerJwt("worker-token");
        String fullJson = """
                {
                  "eventId": "evt-brand-001",
                  "cameraId": "cam-casa-01",
                  "capturedAt": "2026-04-20T10:15:30Z",
                  "matriculeLu": "48021|ب|6",
                  "categorieIa": "car",
                  "couleurIa": "white",
                  "confianceYolo": 0.94,
                  "confianceOcr": 0.89,
                  "imageS3Key": "detections/2026/04/20/evt-brand-001.jpg",
                  "marqueIa": "Dacia",
                  "modeleIa": "Logan",
                  "confianceMarque": 0.88
                }
                """;
        DetectionIngestionResponse serviceResponse = new DetectionIngestionResponse(
                108L,
                "evt-brand-001",
                "cam-casa-01",
                CAPTURED_AT,
                "48021|ب|6",
                false,
                null
        );
        when(detectionIngestionService.ingest(any(DetectionIngestionRequest.class))).thenReturn(serviceResponse);

        mockMvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer worker-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(fullJson))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.detectionId").value(108))
                .andExpect(jsonPath("$.eventId").value("evt-brand-001"));

        ArgumentCaptor<DetectionIngestionRequest> captor = ArgumentCaptor.forClass(DetectionIngestionRequest.class);
        verify(detectionIngestionService).ingest(captor.capture());
        DetectionIngestionRequest captured = captor.getValue();
        assertThat(captured.marqueIa()).isEqualTo("Dacia");
        assertThat(captured.modeleIa()).isEqualTo("Logan");
        assertThat(captured.confianceMarque()).isEqualTo(0.88);
    }

    @Test
    void ingestWithLegacyJsonWithoutBrandModelFieldsReturnsCreatedWithNullFields() throws Exception {
        mockWorkerJwt("worker-token");
        String legacyJson = """
                {
                  "eventId": "evt-legacy-001",
                  "cameraId": "cam-casa-01",
                  "capturedAt": "2026-04-20T10:15:30Z",
                  "matriculeLu": "48021|ب|6",
                  "categorieIa": "car",
                  "couleurIa": "white",
                  "confianceYolo": 0.94,
                  "confianceOcr": 0.89,
                  "imageS3Key": "detections/2026/04/20/evt-legacy-001.jpg"
                }
                """;
        DetectionIngestionResponse serviceResponse = new DetectionIngestionResponse(
                109L,
                "evt-legacy-001",
                "cam-casa-01",
                CAPTURED_AT,
                "48021|ب|6",
                false,
                null
        );
        when(detectionIngestionService.ingest(any(DetectionIngestionRequest.class))).thenReturn(serviceResponse);

        mockMvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer worker-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(legacyJson))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.detectionId").value(109))
                .andExpect(jsonPath("$.eventId").value("evt-legacy-001"));

        ArgumentCaptor<DetectionIngestionRequest> captor = ArgumentCaptor.forClass(DetectionIngestionRequest.class);
        verify(detectionIngestionService).ingest(captor.capture());
        DetectionIngestionRequest captured = captor.getValue();
        assertThat(captured.marqueIa()).isNull();
        assertThat(captured.modeleIa()).isNull();
        assertThat(captured.confianceMarque()).isNull();
    }

    @Test
    void ingestWithInvalidBrandModelFieldsReturnsBadRequestWithFieldErrors() throws Exception {
        mockWorkerJwt("worker-token");
        DetectionIngestionRequest invalidRequest = new DetectionIngestionRequest(
                "evt-invalid-brand",
                "cam-casa-01",
                CAPTURED_AT,
                "48021|ب|6",
                "car",
                "white",
                0.94,
                0.89,
                "detections/2026/04/20/evt-invalid-brand.jpg",
                "M".repeat(65),
                "L".repeat(65),
                1.5
        );

        mockMvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer worker-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRequest)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.path").value(ENDPOINT))
                .andExpect(jsonPath("$.fieldErrors.length()").value(3))
                .andExpect(jsonPath("$.fieldErrors[*].field", containsInAnyOrder(
                        "marqueIa", "modeleIa", "confianceMarque"
                )));

        verifyNoInteractions(detectionIngestionService);
    }

    private void mockWorkerJwt(String token) {
        Jwt workerJwt = buildJwt(
                "service-account-smartroad-ai-worker",
                List.of(SmartRoadRole.DETECTION_WRITE.name()),
                "smartroad-ai-worker"
        );
        when(jwtDecoder.decode(token)).thenReturn(workerJwt);
    }

    private Jwt buildJwt(String username, List<String> roles, String clientId) {
        Instant now = Instant.now();
        return Jwt.withTokenValue("mock-token")
                .header("alg", "RS256")
                .subject("sub-" + username)
                .issuer(SMARTROAD_ISSUER)
                .audience(List.of("smartroad-api"))
                .issuedAt(now.minusSeconds(10))
                .expiresAt(now.plusSeconds(300))
                .claim("preferred_username", username)
                .claim("azp", clientId)
                .claim("realm_access", Map.of("roles", roles))
                .build();
    }

    private DetectionIngestionRequest buildValidRequest(String eventId, String cameraId, String matriculeLu) {
        return new DetectionIngestionRequest(
                eventId,
                cameraId,
                CAPTURED_AT,
                matriculeLu,
                "car",
                "white",
                0.94,
                0.89,
                "detections/2026/04/20/" + eventId + ".jpg"
        );
    }
}
