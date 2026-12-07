package com.smartroad.security;

import com.smartroad.config.SecurityConfig;
import com.smartroad.controller.AuthIdentityController;
import com.smartroad.controller.HealthController;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidationException;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {HealthController.class, AuthIdentityController.class})
@Import(SecurityConfig.class)
@TestPropertySource(properties = {
        "smartroad.security.issuer-uri=http://localhost:8180/realms/smartroad",
        "smartroad.security.jwk-set-uri=http://localhost:8180/realms/smartroad/protocol/openid-connect/certs",
        "smartroad.security.expected-audience=smartroad-api",
        "smartroad.security.allowed-origins=http://localhost:5173"
})
class KeycloakSecurityTest {

    private static final String SMARTROAD_ISSUER = "http://localhost:8180/realms/smartroad";
    private static final String OTHER_REALM_ISSUER = "http://localhost:8180/realms/ticketflow";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    private final OAuth2TokenValidator<Jwt> tokenValidator = new DelegatingOAuth2TokenValidator<>(
            JwtValidators.createDefaultWithIssuer(SMARTROAD_ISSUER),
            new AudienceValidator("smartroad-api")
    );

    private Jwt buildJwt(String issuer, List<String> audience, String username, List<String> roles, String clientId) {
        Instant now = Instant.now();
        return Jwt.withTokenValue("mock-token")
                .header("alg", "RS256")
                .subject("sub-" + username)
                .issuer(issuer)
                .audience(audience)
                .issuedAt(now.minusSeconds(10))
                .expiresAt(now.plusSeconds(300))
                .claim("preferred_username", username)
                .claim("email", username + "@smartroad.local")
                .claim("azp", clientId)
                .claim("realm_access", Map.of("roles", roles))
                .build();
    }

    @Test
    void validatorAcceptsSmartroadTokenWithExpectedAudience() {
        Jwt jwt = buildJwt(SMARTROAD_ISSUER, List.of("smartroad-api"), "operator1", List.of("OPERATOR"), "smartroad-web");

        OAuth2TokenValidatorResult result = tokenValidator.validate(jwt);

        assertThat(result.hasErrors()).isFalse();
    }

    @Test
    void validatorRejectsTokenFromAnotherRealm() {
        Jwt jwt = buildJwt(OTHER_REALM_ISSUER, List.of("smartroad-api"), "user1", List.of("OPERATOR"), "smartroad-web");

        OAuth2TokenValidatorResult result = tokenValidator.validate(jwt);

        assertThat(result.hasErrors()).isTrue();
    }

    @Test
    void validatorRejectsTokenWithoutExpectedAudience() {
        Jwt jwt = buildJwt(SMARTROAD_ISSUER, List.of("account"), "operator1", List.of("OPERATOR"), "smartroad-web");

        OAuth2TokenValidatorResult result = tokenValidator.validate(jwt);

        assertThat(result.hasErrors()).isTrue();
    }

    @Test
    void healthEndpointIsPublic() throws Exception {
        mockMvc.perform(get("/api/v1/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void meEndpointRequiresAuthentication() throws Exception {
        mockMvc.perform(get("/api/v1/me"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void meEndpointReturnsOnlyWhitelistedSmartRoadRoles() throws Exception {
        Jwt jwt = buildJwt(
                SMARTROAD_ISSUER,
                List.of("smartroad-api"),
                "operator1",
                List.of("OPERATOR", "default-roles-smartroad", "offline_access", "UNKNOWN_ROLE"),
                "smartroad-web"
        );
        when(jwtDecoder.decode("valid-operator-token")).thenReturn(jwt);

        mockMvc.perform(get("/api/v1/me")
                        .header("Authorization", "Bearer valid-operator-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("operator1"))
                .andExpect(jsonPath("$.roles.length()").value(1))
                .andExpect(jsonPath("$.roles[0]").value(SmartRoadRole.OPERATOR.name()))
                .andExpect(jsonPath("$.issuer").value(SMARTROAD_ISSUER))
                .andExpect(jsonPath("$.audience[0]").value("smartroad-api"));
    }

    @Test
    void internalEndpointRejectsHumanRoles() throws Exception {
        Jwt adminJwt = buildJwt(
                SMARTROAD_ISSUER,
                List.of("smartroad-api"),
                "admin1",
                List.of(SmartRoadRole.ADMIN.name(), SmartRoadRole.OPERATOR.name()),
                "smartroad-web"
        );
        when(jwtDecoder.decode("admin-token")).thenReturn(adminJwt);

        mockMvc.perform(get("/api/v1/internal/status")
                        .header("Authorization", "Bearer admin-token"))
                .andExpect(status().isForbidden());
    }

    @Test
    void internalEndpointAllowsWorkerWithDetectionWriteRole() throws Exception {
        Jwt workerJwt = buildJwt(
                SMARTROAD_ISSUER,
                List.of("smartroad-api"),
                "service-account-smartroad-ai-worker",
                List.of(SmartRoadRole.DETECTION_WRITE.name()),
                "smartroad-ai-worker"
        );
        when(jwtDecoder.decode("worker-token")).thenReturn(workerJwt);

        mockMvc.perform(get("/api/v1/internal/status")
                        .header("Authorization", "Bearer worker-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("AUTHORIZED"))
                .andExpect(jsonPath("$.principal").value("service-account-smartroad-ai-worker"))
                .andExpect(jsonPath("$.roles.length()").value(1))
                .andExpect(jsonPath("$.roles[0]").value(SmartRoadRole.DETECTION_WRITE.name()));
    }

    @Test
    void tokenRejectedByDecoderReturnsUnauthorized() throws Exception {
        when(jwtDecoder.decode("other-realm-token"))
                .thenThrow(new JwtValidationException("Invalid issuer", List.of(new OAuth2Error("invalid_token"))));

        mockMvc.perform(get("/api/v1/me")
                        .header("Authorization", "Bearer other-realm-token"))
                .andExpect(status().isUnauthorized());
    }
}
