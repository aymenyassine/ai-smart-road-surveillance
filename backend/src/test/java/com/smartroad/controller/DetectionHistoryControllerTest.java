package com.smartroad.controller;

import com.smartroad.config.SecurityConfig;
import com.smartroad.dto.DetectionHistoryItemResponse;
import com.smartroad.dto.PageResponse;
import com.smartroad.exception.GlobalExceptionHandler;
import com.smartroad.security.SmartRoadRole;
import com.smartroad.service.DetectionHistoryService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = DetectionHistoryController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = {
        "smartroad.security.issuer-uri=http://localhost:8180/realms/smartroad",
        "smartroad.security.jwk-set-uri=http://localhost:8180/realms/smartroad/protocol/openid-connect/certs",
        "smartroad.security.expected-audience=smartroad-api",
        "smartroad.security.allowed-origins=http://localhost:5173"
})
class DetectionHistoryControllerTest {

    private static final String BASE_PATH = "/api/v1/detections";
    private static final String SMARTROAD_ISSUER = "http://localhost:8180/realms/smartroad";
    private static final Instant FROM = Instant.parse("2026-04-20T08:00:00Z");
    private static final Instant CAPTURED_AT = Instant.parse("2026-04-20T10:15:30Z");
    private static final Instant CREATED_AT = Instant.parse("2026-04-20T10:15:31Z");
    private static final Instant TO = Instant.parse("2026-04-20T12:00:00Z");

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private DetectionHistoryService detectionHistoryService;

    @Test
    void listDetectionsWithoutTokenReturnsUnauthorized() throws Exception {
        mockMvc.perform(get(BASE_PATH))
                .andExpect(status().isUnauthorized());

        verifyNoInteractions(detectionHistoryService);
    }

    @Test
    void listDetectionsWithWorkerTokenReturnsForbidden() throws Exception {
        mockRoleJwt(
                "worker-token",
                "service-account-smartroad-ai-worker",
                SmartRoadRole.DETECTION_WRITE,
                "smartroad-ai-worker"
        );

        mockMvc.perform(get(BASE_PATH)
                        .header("Authorization", "Bearer worker-token"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(detectionHistoryService);
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"OPERATOR", "REPORT_MANAGER", "ADMIN"})
    void listDetectionsReturnsOkForHumanRoles(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");

        PageResponse<DetectionHistoryItemResponse> response = new PageResponse<>(
                List.of(buildItem(101L)),
                0,
                20,
                1,
                1,
                true,
                true
        );
        when(detectionHistoryService.listDetections("48021|ب|6", "cam-casa-01", FROM, TO, 0, 20))
                .thenReturn(response);

        mockMvc.perform(get(BASE_PATH)
                        .param("matricule", "48021|ب|6")
                        .param("cameraId", "cam-casa-01")
                        .param("from", FROM.toString())
                        .param("to", TO.toString())
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].id").value(101))
                .andExpect(jsonPath("$.content[0].cameraId").value("cam-casa-01"))
                .andExpect(jsonPath("$.content[0].matriculeLu").value("48021|ب|6"))
                .andExpect(jsonPath("$.content[0].marqueIa").value("Dacia"))
                .andExpect(jsonPath("$.content[0].modeleIa").value("Logan"))
                .andExpect(jsonPath("$.content[0].confianceMarque").value(0.88))
                .andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    void listDetectionsWithInvalidIsoFromParamReturnsBadRequest() throws Exception {
        mockRoleJwt("operator-token", "operator1", SmartRoadRole.OPERATOR, "smartroad-web");

        mockMvc.perform(get(BASE_PATH)
                        .param("from", "not-a-timestamp")
                        .header("Authorization", "Bearer operator-token"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.message").value("Paramètre invalide : from"))
                .andExpect(jsonPath("$.path").value(BASE_PATH))
                .andExpect(jsonPath("$.fieldErrors.length()").value(0));

        verifyNoInteractions(detectionHistoryService);
    }

    @Test
    void listDetectionsWhenServiceThrowsIllegalArgumentReturnsBadRequest() throws Exception {
        mockRoleJwt("operator-token", "operator1", SmartRoadRole.OPERATOR, "smartroad-web");
        when(detectionHistoryService.listDetections(null, null, TO, FROM, 0, 20))
                .thenThrow(new IllegalArgumentException("La borne temporelle 'from' doit être antérieure ou égale à 'to'"));

        mockMvc.perform(get(BASE_PATH)
                        .param("from", TO.toString())
                        .param("to", FROM.toString())
                        .header("Authorization", "Bearer operator-token"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.message").value("La borne temporelle 'from' doit être antérieure ou égale à 'to'"))
                .andExpect(jsonPath("$.path").value(BASE_PATH))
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

    private DetectionHistoryItemResponse buildItem(Long id) {
        return new DetectionHistoryItemResponse(
                id,
                "evt-hist-101",
                "cam-casa-01",
                "Casablanca Nord",
                CAPTURED_AT,
                "48021|ب|6",
                "car",
                "white",
                0.94,
                0.89,
                "detections/2026/04/20/evt-hist-101.jpg",
                CREATED_AT,
                "Dacia",
                "Logan",
                0.88
        );
    }
}
