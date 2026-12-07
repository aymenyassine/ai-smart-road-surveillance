package com.smartroad.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartroad.config.SecurityConfig;
import com.smartroad.dto.CameraCreateRequest;
import com.smartroad.dto.CameraResponse;
import com.smartroad.dto.CameraUpdateRequest;
import com.smartroad.exception.CameraAlreadyExistsException;
import com.smartroad.exception.CameraNotFoundException;
import com.smartroad.exception.GlobalExceptionHandler;
import com.smartroad.security.SmartRoadRole;
import com.smartroad.service.CameraService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = CameraController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = {
        "smartroad.security.issuer-uri=http://localhost:8180/realms/smartroad",
        "smartroad.security.jwk-set-uri=http://localhost:8180/realms/smartroad/protocol/openid-connect/certs",
        "smartroad.security.expected-audience=smartroad-api",
        "smartroad.security.allowed-origins=http://localhost:5173"
})
class CameraControllerTest {

    private static final String BASE_PATH = "/api/v1/cameras";
    private static final String SMARTROAD_ISSUER = "http://localhost:8180/realms/smartroad";
    private static final Instant CREATED_AT = Instant.parse("2026-04-20T09:00:00Z");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private CameraService cameraService;

    @Test
    void listCamerasWithoutTokenReturnsUnauthorized() throws Exception {
        mockMvc.perform(get(BASE_PATH))
                .andExpect(status().isUnauthorized());

        verifyNoInteractions(cameraService);
    }

    @Test
    void getCamerasWithDetectionWriteTokenReturnsForbidden() throws Exception {
        mockRoleJwt(
                "worker-token",
                "service-account-smartroad-ai-worker",
                SmartRoadRole.DETECTION_WRITE,
                "smartroad-ai-worker"
        );

        mockMvc.perform(get(BASE_PATH)
                        .header("Authorization", "Bearer worker-token"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get(BASE_PATH + "/cam-casa-01")
                        .header("Authorization", "Bearer worker-token"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(cameraService);
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"OPERATOR", "REPORT_MANAGER", "ADMIN"})
    void getCamerasReturnsOkForOperatorReportManagerAndAdmin(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");

        CameraResponse camera = buildCameraResponse("cam-casa-01", "Casablanca Nord");
        when(cameraService.listCameras(true)).thenReturn(List.of(camera));
        when(cameraService.getCamera("cam-casa-01")).thenReturn(camera);

        mockMvc.perform(get(BASE_PATH)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value("cam-casa-01"));

        mockMvc.perform(get(BASE_PATH + "/cam-casa-01")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value("cam-casa-01"))
                .andExpect(jsonPath("$.nom").value("Casablanca Nord"));
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"OPERATOR", "REPORT_MANAGER"})
    void postAndPutCameraWithOperatorOrReportManagerReturnsForbidden(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");

        CameraCreateRequest createRequest = buildValidCreateRequest("cam-tanger-01");
        CameraUpdateRequest updateRequest = buildValidUpdateRequest();

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createRequest)))
                .andExpect(status().isForbidden());

        mockMvc.perform(put(BASE_PATH + "/cam-casa-01")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateRequest)))
                .andExpect(status().isForbidden());

        verifyNoInteractions(cameraService);
    }

    @Test
    void postAndPutCameraWithAdminReturnsCreatedAndOk() throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");

        CameraCreateRequest createRequest = buildValidCreateRequest("cam-tanger-01");
        CameraUpdateRequest updateRequest = buildValidUpdateRequest();
        CameraResponse created = buildCameraResponse("cam-tanger-01", "Tanger Port");
        CameraResponse updated = buildCameraResponse("cam-tanger-01", "Tanger Centre");

        when(cameraService.create(any(CameraCreateRequest.class))).thenReturn(created);
        when(cameraService.update(eq("cam-tanger-01"), any(CameraUpdateRequest.class))).thenReturn(updated);

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createRequest)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("cam-tanger-01"))
                .andExpect(jsonPath("$.nom").value("Tanger Port"));

        mockMvc.perform(put(BASE_PATH + "/cam-tanger-01")
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value("cam-tanger-01"))
                .andExpect(jsonPath("$.nom").value("Tanger Centre"));
    }

    @Test
    void createCameraWithInvalidIdPatternAndOutOfRangeLatitudeReturnsBadRequest() throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");

        CameraCreateRequest invalidRequest = new CameraCreateRequest(
                "cam invalid/01",
                "Tanger Port",
                95.0,
                -5.8340,
                6.0,
                0.0,
                -20.0,
                70.0,
                true
        );

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRequest)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.path").value(BASE_PATH))
                .andExpect(jsonPath("$.fieldErrors.length()").value(2))
                .andExpect(jsonPath("$.fieldErrors[*].field", containsInAnyOrder("id", "latitude")));

        verifyNoInteractions(cameraService);
    }

    @Test
    void getCameraWhenNotFoundReturnsNotFound() throws Exception {
        mockRoleJwt("operator-token", "operator1", SmartRoadRole.OPERATOR, "smartroad-web");
        when(cameraService.getCamera("cam-inconnue")).thenThrow(new CameraNotFoundException("cam-inconnue"));

        mockMvc.perform(get(BASE_PATH + "/cam-inconnue")
                        .header("Authorization", "Bearer operator-token"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.path").value(BASE_PATH + "/cam-inconnue"));
    }

    @Test
    void createCameraWhenAlreadyExistsReturnsConflict() throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");
        CameraCreateRequest request = buildValidCreateRequest("cam-casa-01");
        when(cameraService.create(any(CameraCreateRequest.class)))
                .thenThrow(new CameraAlreadyExistsException("cam-casa-01"));

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.error").value("Conflict"))
                .andExpect(jsonPath("$.path").value(BASE_PATH));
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

    private CameraCreateRequest buildValidCreateRequest(String id) {
        return new CameraCreateRequest(
                id,
                "Tanger Port",
                35.7595,
                -5.8340,
                8.0,
                30.0,
                -15.0,
                75.0,
                true
        );
    }

    private CameraUpdateRequest buildValidUpdateRequest() {
        return new CameraUpdateRequest(
                "Tanger Centre",
                35.7670,
                -5.7998,
                9.0,
                45.0,
                -20.0,
                70.0,
                true
        );
    }

    private CameraResponse buildCameraResponse(String id, String nom) {
        return new CameraResponse(
                id,
                nom,
                33.5731,
                -7.5898,
                6.0,
                0.0,
                -20.0,
                70.0,
                true,
                CREATED_AT
        );
    }
}
