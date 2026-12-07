package com.smartroad.controller;

import com.smartroad.config.SecurityConfig;
import com.smartroad.dto.AlertStatsByStatus;
import com.smartroad.dto.AlertStatsByType;
import com.smartroad.dto.DashboardStatsResponse;
import com.smartroad.exception.GlobalExceptionHandler;
import com.smartroad.security.SmartRoadRole;
import com.smartroad.service.StatsService;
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

@WebMvcTest(controllers = StatsController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = {
        "smartroad.security.issuer-uri=http://localhost:8180/realms/smartroad",
        "smartroad.security.jwk-set-uri=http://localhost:8180/realms/smartroad/protocol/openid-connect/certs",
        "smartroad.security.expected-audience=smartroad-api",
        "smartroad.security.allowed-origins=http://localhost:5173"
})
class StatsControllerTest {

    private static final String OVERVIEW_PATH = "/api/v1/stats/overview";
    private static final String SMARTROAD_ISSUER = "http://localhost:8180/realms/smartroad";
    private static final Instant GENERATED_AT = Instant.parse("2026-04-20T12:00:00Z");

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private StatsService statsService;

    @Test
    void getOverviewWithoutTokenReturnsUnauthorized() throws Exception {
        mockMvc.perform(get(OVERVIEW_PATH))
                .andExpect(status().isUnauthorized());

        verifyNoInteractions(statsService);
    }

    @Test
    void getOverviewWithWorkerTokenReturnsForbidden() throws Exception {
        mockRoleJwt(
                "worker-token",
                "service-account-smartroad-ai-worker",
                SmartRoadRole.DETECTION_WRITE,
                "smartroad-ai-worker"
        );

        mockMvc.perform(get(OVERVIEW_PATH)
                        .header("Authorization", "Bearer worker-token"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(statsService);
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"OPERATOR", "REPORT_MANAGER", "ADMIN"})
    void getOverviewReturnsOkForHumanRoles(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");

        DashboardStatsResponse stats = new DashboardStatsResponse(
                1420L,
                35L,
                18L,
                11L,
                7L,
                new AlertStatsByStatus(9L, 6L, 14L, 6L),
                new AlertStatsByType(20L, 10L, 5L),
                GENERATED_AT
        );
        when(statsService.getOverview()).thenReturn(stats);

        mockMvc.perform(get(OVERVIEW_PATH)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalDetections").value(1420))
                .andExpect(jsonPath("$.totalAlertes").value(35))
                .andExpect(jsonPath("$.totalSignalements").value(18))
                .andExpect(jsonPath("$.activeSignalements").value(11))
                .andExpect(jsonPath("$.closedSignalements").value(7))
                .andExpect(jsonPath("$.alertesByStatus.newAlerts").value(9))
                .andExpect(jsonPath("$.alertesByStatus.underReview").value(6))
                .andExpect(jsonPath("$.alertesByStatus.confirmed").value(14))
                .andExpect(jsonPath("$.alertesByStatus.dismissed").value(6))
                .andExpect(jsonPath("$.alertesByType.vehicleMatch").value(20))
                .andExpect(jsonPath("$.alertesByType.attributeMismatch").value(10))
                .andExpect(jsonPath("$.alertesByType.lowConfidence").value(5))
                .andExpect(jsonPath("$.generatedAt").value(GENERATED_AT.toString()));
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
