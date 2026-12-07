package com.smartroad.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartroad.config.SecurityConfig;
import com.smartroad.domain.AlertDecision;
import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;
import com.smartroad.domain.SignalementStatus;
import com.smartroad.dto.AlertDecisionRequest;
import com.smartroad.dto.AlertDetailResponse;
import com.smartroad.dto.AlertListItemResponse;
import com.smartroad.dto.DetectionSummaryResponse;
import com.smartroad.dto.PageResponse;
import com.smartroad.dto.SignalementSummaryResponse;
import com.smartroad.exception.AlertNotFoundException;
import com.smartroad.exception.GlobalExceptionHandler;
import com.smartroad.exception.InvalidAlertTransitionException;
import com.smartroad.security.SmartRoadRole;
import com.smartroad.service.AlertSupervisionService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.hamcrest.Matchers.contains;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = AlertController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = {
        "smartroad.security.issuer-uri=http://localhost:8180/realms/smartroad",
        "smartroad.security.jwk-set-uri=http://localhost:8180/realms/smartroad/protocol/openid-connect/certs",
        "smartroad.security.expected-audience=smartroad-api",
        "smartroad.security.allowed-origins=http://localhost:5173"
})
class AlertControllerTest {

    private static final String BASE_PATH = "/api/v1/alerts";
    private static final String SMARTROAD_ISSUER = "http://localhost:8180/realms/smartroad";
    private static final Instant CAPTURED_AT = Instant.parse("2026-04-20T10:15:30Z");
    private static final Instant CREATED_AT = Instant.parse("2026-04-20T10:15:31Z");
    private static final Instant DECIDED_AT = Instant.parse("2026-04-20T10:20:00Z");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private AlertSupervisionService alertSupervisionService;

    @Test
    void listAlertsWithoutTokenReturnsUnauthorized() throws Exception {
        mockMvc.perform(get(BASE_PATH))
                .andExpect(status().isUnauthorized());

        verifyNoInteractions(alertSupervisionService);
    }

    @Test
    void listAlertsWithReportManagerTokenReturnsForbidden() throws Exception {
        mockRoleJwt("report-manager-token", "manager1", SmartRoadRole.REPORT_MANAGER, "smartroad-web");

        mockMvc.perform(get(BASE_PATH)
                        .header("Authorization", "Bearer report-manager-token"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(alertSupervisionService);
    }

    @Test
    void listAlertsWithWorkerTokenReturnsForbidden() throws Exception {
        mockRoleJwt(
                "worker-token",
                "service-account-smartroad-ai-worker",
                SmartRoadRole.DETECTION_WRITE,
                "smartroad-ai-worker"
        );

        mockMvc.perform(get(BASE_PATH)
                        .header("Authorization", "Bearer worker-token"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(alertSupervisionService);
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"OPERATOR", "ADMIN"})
    void allAlertEndpointsReturnOkForOperatorAndAdmin(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");

        PageResponse<AlertListItemResponse> pageResponse = new PageResponse<>(
                List.of(buildListItem(501L)),
                0,
                20,
                1,
                1,
                true,
                true
        );
        AlertDetailResponse detailResponse = buildDetail(501L, AlertStatus.NEW, null, null, null);
        AlertDetailResponse reviewedResponse = buildDetail(501L, AlertStatus.UNDER_REVIEW, null, null, null);
        AlertDetailResponse decidedResponse = buildDetail(
                501L,
                AlertStatus.CONFIRMED,
                "Plaque confirmée",
                15L,
                DECIDED_AT
        );

        when(alertSupervisionService.listAlerts(null, null, 0, 20)).thenReturn(pageResponse);
        when(alertSupervisionService.getAlertDetail(501L)).thenReturn(detailResponse);
        when(alertSupervisionService.startReview(eq(501L), any(Authentication.class))).thenReturn(reviewedResponse);
        when(alertSupervisionService.decide(eq(501L), any(AlertDecisionRequest.class), any(Authentication.class)))
                .thenReturn(decidedResponse);

        mockMvc.perform(get(BASE_PATH)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].id").value(501))
                .andExpect(jsonPath("$.content[0].detectionId").value(101));

        mockMvc.perform(get(BASE_PATH + "/501")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(501))
                .andExpect(jsonPath("$.statut").value(AlertStatus.NEW.name()))
                .andExpect(jsonPath("$.detection.marqueIa").value("Dacia"))
                .andExpect(jsonPath("$.detection.modeleIa").value("Logan"))
                .andExpect(jsonPath("$.detection.confianceMarque").value(0.88));

        mockMvc.perform(post(BASE_PATH + "/501/review")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(501))
                .andExpect(jsonPath("$.statut").value(AlertStatus.UNDER_REVIEW.name()));

        AlertDecisionRequest decisionRequest = new AlertDecisionRequest(
                AlertDecision.CONFIRMED,
                "Plaque confirmée"
        );
        mockMvc.perform(post(BASE_PATH + "/501/decision")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(decisionRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(501))
                .andExpect(jsonPath("$.statut").value(AlertStatus.CONFIRMED.name()))
                .andExpect(jsonPath("$.decisionMotif").value("Plaque confirmée"));
    }

    @Test
    void decideWithBlankMotifReturnsBadRequestWithFieldErrors() throws Exception {
        mockRoleJwt("operator-token", "operator1", SmartRoadRole.OPERATOR, "smartroad-web");
        AlertDecisionRequest invalidRequest = new AlertDecisionRequest(AlertDecision.CONFIRMED, "   ");

        mockMvc.perform(post(BASE_PATH + "/501/decision")
                        .header("Authorization", "Bearer operator-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRequest)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.path").value(BASE_PATH + "/501/decision"))
                .andExpect(jsonPath("$.fieldErrors.length()").value(1))
                .andExpect(jsonPath("$.fieldErrors[*].field", contains("motif")));

        verifyNoInteractions(alertSupervisionService);
    }

    @Test
    void listAlertsWithInvalidStatutQueryParamReturnsBadRequestApiErrorResponse() throws Exception {
        mockRoleJwt("operator-token", "operator1", SmartRoadRole.OPERATOR, "smartroad-web");

        mockMvc.perform(get(BASE_PATH)
                        .param("statut", "INVALIDE")
                        .header("Authorization", "Bearer operator-token"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.message").value("Paramètre invalide : statut"))
                .andExpect(jsonPath("$.path").value(BASE_PATH))
                .andExpect(jsonPath("$.fieldErrors").isArray())
                .andExpect(jsonPath("$.fieldErrors.length()").value(0));

        verifyNoInteractions(alertSupervisionService);
    }

    @Test
    void getAlertDetailWhenNotFoundReturnsNotFound() throws Exception {
        mockRoleJwt("operator-token", "operator1", SmartRoadRole.OPERATOR, "smartroad-web");
        when(alertSupervisionService.getAlertDetail(999L)).thenThrow(new AlertNotFoundException(999L));

        mockMvc.perform(get(BASE_PATH + "/999")
                        .header("Authorization", "Bearer operator-token"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.message").value("Alerte introuvable : 999"))
                .andExpect(jsonPath("$.path").value(BASE_PATH + "/999"))
                .andExpect(jsonPath("$.fieldErrors.length()").value(0));
    }

    @Test
    void startReviewWhenTransitionInvalidReturnsConflict() throws Exception {
        mockRoleJwt("operator-token", "operator1", SmartRoadRole.OPERATOR, "smartroad-web");
        when(alertSupervisionService.startReview(eq(501L), any(Authentication.class)))
                .thenThrow(new InvalidAlertTransitionException(501L, AlertStatus.CONFIRMED, AlertStatus.UNDER_REVIEW));

        mockMvc.perform(post(BASE_PATH + "/501/review")
                        .header("Authorization", "Bearer operator-token"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.error").value("Conflict"))
                .andExpect(jsonPath("$.path").value(BASE_PATH + "/501/review"))
                .andExpect(jsonPath("$.fieldErrors.length()").value(0));
    }

    private void mockRoleJwt(String token, String username, SmartRoadRole role, String clientId) {
        Instant now = Instant.now();
        Jwt jwt = Jwt.withTokenValue(token)
                .header("alg", "RS256")
                .subject("sub-" + username)
                .issuer(SMARTROAD_ISSUER)
                .audience(List.of("smartroad-api"))
                .issuedAt(now.minusSeconds(10))
                .expiresAt(now.plusSeconds(300))
                .claim("preferred_username", username)
                .claim("azp", clientId)
                .claim("realm_access", Map.of("roles", List.of(role.name())))
                .build();
        when(jwtDecoder.decode(token)).thenReturn(jwt);
    }

    private AlertListItemResponse buildListItem(Long id) {
        return new AlertListItemResponse(
                id,
                AlertType.VEHICLE_MATCH,
                AlertStatus.NEW,
                CREATED_AT,
                101L,
                "48021|ب|6",
                "cam-casa-01",
                "Casablanca Nord",
                0.89,
                42L,
                null,
                null
        );
    }

    private AlertDetailResponse buildDetail(
            Long id,
            AlertStatus statut,
            String decisionMotif,
            Long decidedBy,
            Instant decidedAt
    ) {
        return new AlertDetailResponse(
                id,
                AlertType.VEHICLE_MATCH,
                statut,
                decisionMotif,
                decidedBy,
                decidedAt,
                CREATED_AT,
                new DetectionSummaryResponse(
                        101L,
                        "evt-alert-501",
                        "cam-casa-01",
                        "Casablanca Nord",
                        CAPTURED_AT,
                        "48021|ب|6",
                        "car",
                        "white",
                        0.94,
                        0.89,
                        "detections/2026/04/20/evt-alert-501.jpg",
                        "Dacia",
                        "Logan",
                        0.88
                ),
                new SignalementSummaryResponse(
                        42L,
                        "48021|ب|6",
                        "Dacia",
                        "Logan",
                        "white",
                        "car",
                        "Véhicule recherché",
                        SignalementStatus.ACTIF,
                        null
                )
        );
    }
}
