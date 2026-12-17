package com.smartroad.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartroad.config.SecurityConfig;
import com.smartroad.domain.SimulationState;
import com.smartroad.dto.PageResponse;
import com.smartroad.dto.SimulationRunResponse;
import com.smartroad.dto.SimulationStartRequest;
import com.smartroad.dto.SimulationVehicleResponse;
import com.smartroad.dto.SimulationVehiclesResponse;
import com.smartroad.exception.GlobalExceptionHandler;
import com.smartroad.exception.InvalidSimulationStateException;
import com.smartroad.security.SmartRoadRole;
import com.smartroad.service.SimulationService;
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
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = SimulationController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = {
        "smartroad.security.issuer-uri=http://localhost:8180/realms/smartroad",
        "smartroad.security.jwk-set-uri=http://localhost:8180/realms/smartroad/protocol/openid-connect/certs",
        "smartroad.security.expected-audience=smartroad-api",
        "smartroad.security.allowed-origins=http://localhost:5173"
})
class SimulationControllerTest {

    private static final String BASE_PATH = "/api/v1/simulation";
    private static final String SMARTROAD_ISSUER = "http://localhost:8180/realms/smartroad";
    private static final Instant STARTED_AT = Instant.parse("2026-04-21T10:00:00Z");
    private static final Instant STOPPED_AT = Instant.parse("2026-04-21T10:30:00Z");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private SimulationService simulationService;

    @Test
    void simulationEndpointsWithoutTokenReturnUnauthorized() throws Exception {
        mockMvc.perform(get(BASE_PATH + "/status"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post(BASE_PATH + "/start")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validStartRequest())))
                .andExpect(status().isUnauthorized());

        verifyNoInteractions(simulationService);
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"OPERATOR", "REPORT_MANAGER", "DETECTION_WRITE"})
    void simulationEndpointsWithNonAdminRoleReturnForbidden(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        String clientId = role == SmartRoadRole.DETECTION_WRITE ? "smartroad-ai-worker" : "smartroad-web";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, clientId);

        mockMvc.perform(get(BASE_PATH + "/status")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());

        mockMvc.perform(get(BASE_PATH + "/runs")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());

        mockMvc.perform(post(BASE_PATH + "/start")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validStartRequest())))
                .andExpect(status().isForbidden());

        verifyNoInteractions(simulationService);
    }

    @Test
    void allSimulationEndpointsSucceedForAdmin() throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");

        SimulationRunResponse running = new SimulationRunResponse(
                10L, "OSM 33.58600, -7.63500 · 500m · 5 véhicules", SimulationState.RUNNING, 1L, STARTED_AT, null
        );
        SimulationRunResponse paused = new SimulationRunResponse(
                10L, "OSM 33.58600, -7.63500 · 500m · 5 véhicules", SimulationState.PAUSED, 1L, STARTED_AT, null
        );
        SimulationRunResponse stopped = new SimulationRunResponse(
                10L, "OSM 33.58600, -7.63500 · 500m · 5 véhicules", SimulationState.STOPPED, 1L, STARTED_AT, STOPPED_AT
        );
        PageResponse<SimulationRunResponse> runsPage = new PageResponse<>(
                List.of(running), 0, 20, 1, 1, true, true
        );

        when(simulationService.start(any(SimulationStartRequest.class), any(Authentication.class)))
                .thenReturn(running);
        when(simulationService.getCurrentRun()).thenReturn(running);
        when(simulationService.listRuns(0, 20)).thenReturn(runsPage);
        when(simulationService.pause(any(Authentication.class))).thenReturn(paused);
        when(simulationService.resume(any(Authentication.class))).thenReturn(running);
        when(simulationService.stop(any(Authentication.class))).thenReturn(stopped);

        mockMvc.perform(post(BASE_PATH + "/start")
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validStartRequest())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(10))
                .andExpect(jsonPath("$.scenario").value("OSM 33.58600, -7.63500 · 500m · 5 véhicules"))
                .andExpect(jsonPath("$.etat").value(SimulationState.RUNNING.name()));

        mockMvc.perform(get(BASE_PATH + "/status")
                        .header("Authorization", "Bearer admin-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(10))
                .andExpect(jsonPath("$.etat").value(SimulationState.RUNNING.name()));

        mockMvc.perform(get(BASE_PATH + "/runs")
                        .header("Authorization", "Bearer admin-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].id").value(10));

        mockMvc.perform(post(BASE_PATH + "/pause")
                        .header("Authorization", "Bearer admin-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.etat").value(SimulationState.PAUSED.name()));

        mockMvc.perform(post(BASE_PATH + "/resume")
                        .header("Authorization", "Bearer admin-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.etat").value(SimulationState.RUNNING.name()));

        mockMvc.perform(post(BASE_PATH + "/stop")
                        .header("Authorization", "Bearer admin-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.etat").value(SimulationState.STOPPED.name()))
                .andExpect(jsonPath("$.stoppedAt").value(STOPPED_AT.toString()));

        verify(simulationService).start(eq(validStartRequest()), any(Authentication.class));
    }

    @Test
    void startWithOutOfRangeRadiusReturnsBadRequestWithoutStartingRun() throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");

        mockMvc.perform(post(BASE_PATH + "/start")
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"latitude":33.586,"longitude":-7.635,"radiusMeters":249,
                                 "vehicleCount":5,"cameras":[{"id":"camera-1","latitude":33.586,
                                 "longitude":-7.635,"height":6,"yaw":0,"pitch":-20,"fov":70}]}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.path").value(BASE_PATH + "/start"))
                .andExpect(jsonPath("$.fieldErrors.length()").value(1))
                .andExpect(jsonPath("$.fieldErrors[*].field", contains("radiusMeters")));

        verifyNoInteractions(simulationService);
    }

    private static SimulationStartRequest validStartRequest() {
        return new SimulationStartRequest(
                33.586,
                -7.635,
                500,
                5,
                List.of(new com.smartroad.dto.SimulationCameraRequest(
                        "camera-1", 33.586, -7.635, 6.0, 0.0, -20.0, 70.0
                ))
        );
    }

    @Test
    void invalidSimulationStateReturnsConflict() throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");
        when(simulationService.pause(any(Authentication.class)))
                .thenThrow(new InvalidSimulationStateException("Aucune simulation active à mettre en pause"));

        mockMvc.perform(post(BASE_PATH + "/pause")
                        .header("Authorization", "Bearer admin-token"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.error").value("Conflict"))
                .andExpect(jsonPath("$.message").value("Aucune simulation active à mettre en pause"))
                .andExpect(jsonPath("$.path").value(BASE_PATH + "/pause"))
                .andExpect(jsonPath("$.fieldErrors.length()").value(0));
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"ADMIN", "OPERATOR"})
    void liveVehiclesEndpointSucceedsForAdminAndOperator(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-vehicles-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");
        SimulationVehiclesResponse vehiclesResponse = new SimulationVehiclesResponse(
                4.2,
                false,
                List.of(new SimulationVehicleResponse("vehicle-01", 33.5862, -7.6349, 90.0, 4.5, "PFA-001", "passenger"))
        );
        when(simulationService.getLiveVehicles()).thenReturn(vehiclesResponse);

        mockMvc.perform(get(BASE_PATH + "/vehicles")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.time").value(4.2))
                .andExpect(jsonPath("$.finished").value(false))
                .andExpect(jsonPath("$.vehicles.length()").value(1))
                .andExpect(jsonPath("$.vehicles[0].id").value("vehicle-01"))
                .andExpect(jsonPath("$.vehicles[0].latitude").value(33.5862))
                .andExpect(jsonPath("$.vehicles[0].longitude").value(-7.6349))
                .andExpect(jsonPath("$.vehicles[0].plate").value("PFA-001"));
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"REPORT_MANAGER", "DETECTION_WRITE"})
    void liveVehiclesEndpointRejectsNonAdminAndNonOperatorRoles(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-vehicles-denied-token";
        String clientId = role == SmartRoadRole.DETECTION_WRITE ? "smartroad-ai-worker" : "smartroad-web";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, clientId);

        mockMvc.perform(get(BASE_PATH + "/vehicles")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());

        verifyNoInteractions(simulationService);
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
