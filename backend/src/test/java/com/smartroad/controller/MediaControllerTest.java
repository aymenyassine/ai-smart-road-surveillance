package com.smartroad.controller;

import com.smartroad.config.SecurityConfig;
import com.smartroad.dto.PresignedUrlResponse;
import com.smartroad.exception.DetectionNotFoundException;
import com.smartroad.exception.GlobalExceptionHandler;
import com.smartroad.exception.MediaNotFoundException;
import com.smartroad.exception.MediaStorageUnavailableException;
import com.smartroad.security.SmartRoadRole;
import com.smartroad.service.MediaService;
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

@WebMvcTest(controllers = MediaController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = {
        "smartroad.security.issuer-uri=http://localhost:8180/realms/smartroad",
        "smartroad.security.jwk-set-uri=http://localhost:8180/realms/smartroad/protocol/openid-connect/certs",
        "smartroad.security.expected-audience=smartroad-api",
        "smartroad.security.allowed-origins=http://localhost:5173"
})
class MediaControllerTest {

    private static final String CAPTURE_URL_PATH = "/api/v1/detections/101/capture-url";
    private static final String PHOTO_URL_PATH = "/api/v1/signalements/42/photo-url";
    private static final String SMARTROAD_ISSUER = "http://localhost:8180/realms/smartroad";
    private static final Instant EXPIRES_AT = Instant.parse("2026-04-20T10:20:30Z");

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private MediaService mediaService;

    @Test
    void mediaEndpointsWithoutTokenReturnUnauthorized() throws Exception {
        mockMvc.perform(get(CAPTURE_URL_PATH))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get(PHOTO_URL_PATH))
                .andExpect(status().isUnauthorized());

        verifyNoInteractions(mediaService);
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"REPORT_MANAGER", "DETECTION_WRITE"})
    void getDetectionCaptureUrlWithReportManagerOrWorkerReturnsForbidden(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");

        mockMvc.perform(get(CAPTURE_URL_PATH)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());

        verifyNoInteractions(mediaService);
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"OPERATOR", "ADMIN"})
    void getDetectionCaptureUrlWithOperatorOrAdminReturnsOk(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");

        PresignedUrlResponse response = new PresignedUrlResponse(
                "http://localhost:9000/captures/detections/2026/04/20/evt-101.jpg?sig=abc",
                EXPIRES_AT,
                "detections/2026/04/20/evt-101.jpg"
        );
        when(mediaService.getDetectionCaptureUrl(101L)).thenReturn(response);

        mockMvc.perform(get(CAPTURE_URL_PATH)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").value(response.url()))
                .andExpect(jsonPath("$.objectKey").value(response.objectKey()))
                .andExpect(jsonPath("$.expiresAt").value(EXPIRES_AT.toString()));
    }

    @Test
    void getSignalementPhotoUrlWithDetectionWriteReturnsForbidden() throws Exception {
        mockRoleJwt(
                "worker-token",
                "service-account-smartroad-ai-worker",
                SmartRoadRole.DETECTION_WRITE,
                "smartroad-ai-worker"
        );

        mockMvc.perform(get(PHOTO_URL_PATH)
                        .header("Authorization", "Bearer worker-token"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(mediaService);
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"REPORT_MANAGER", "OPERATOR", "ADMIN"})
    void getSignalementPhotoUrlWithAuthorizedRolesReturnsOk(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");

        PresignedUrlResponse response = new PresignedUrlResponse(
                "http://localhost:9000/references/signalements/42/ref.jpg?sig=xyz",
                EXPIRES_AT,
                "signalements/42/ref.jpg"
        );
        when(mediaService.getSignalementPhotoUrl(42L)).thenReturn(response);

        mockMvc.perform(get(PHOTO_URL_PATH)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").value(response.url()))
                .andExpect(jsonPath("$.objectKey").value(response.objectKey()));
    }

    @Test
    void getDetectionCaptureUrlWhenDetectionNotFoundReturnsNotFound() throws Exception {
        mockRoleJwt("operator-token", "operator1", SmartRoadRole.OPERATOR, "smartroad-web");
        when(mediaService.getDetectionCaptureUrl(101L)).thenThrow(new DetectionNotFoundException(101L));

        mockMvc.perform(get(CAPTURE_URL_PATH)
                        .header("Authorization", "Bearer operator-token"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.path").value(CAPTURE_URL_PATH));
    }

    @Test
    void getSignalementPhotoUrlWhenMediaNotFoundReturnsNotFound() throws Exception {
        mockRoleJwt("manager-token", "manager1", SmartRoadRole.REPORT_MANAGER, "smartroad-web");
        when(mediaService.getSignalementPhotoUrl(42L))
                .thenThrow(new MediaNotFoundException("Aucune photo de référence associée au signalement : 42"));

        mockMvc.perform(get(PHOTO_URL_PATH)
                        .header("Authorization", "Bearer manager-token"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.path").value(PHOTO_URL_PATH));
    }

    @Test
    void getDetectionCaptureUrlWhenStorageUnavailableReturnsServiceUnavailable() throws Exception {
        mockRoleJwt("operator-token", "operator1", SmartRoadRole.OPERATOR, "smartroad-web");
        when(mediaService.getDetectionCaptureUrl(101L))
                .thenThrow(new MediaStorageUnavailableException("Stockage médias MinIO indisponible"));

        mockMvc.perform(get(CAPTURE_URL_PATH)
                        .header("Authorization", "Bearer operator-token"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value(503))
                .andExpect(jsonPath("$.error").value("Service Unavailable"))
                .andExpect(jsonPath("$.path").value(CAPTURE_URL_PATH));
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
}
