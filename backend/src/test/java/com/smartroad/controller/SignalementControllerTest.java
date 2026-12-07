package com.smartroad.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartroad.config.SecurityConfig;
import com.smartroad.domain.SignalementStatus;
import com.smartroad.dto.PageResponse;
import com.smartroad.dto.SignalementCreateRequest;
import com.smartroad.dto.SignalementResponse;
import com.smartroad.dto.SignalementUpdateRequest;
import com.smartroad.exception.ActiveSignalementAlreadyExistsException;
import com.smartroad.exception.GlobalExceptionHandler;
import com.smartroad.exception.SignalementAlreadyClosedException;
import com.smartroad.exception.SignalementNotFoundException;
import com.smartroad.security.SmartRoadRole;
import com.smartroad.service.SignalementService;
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

@WebMvcTest(controllers = SignalementController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = {
        "smartroad.security.issuer-uri=http://localhost:8180/realms/smartroad",
        "smartroad.security.jwk-set-uri=http://localhost:8180/realms/smartroad/protocol/openid-connect/certs",
        "smartroad.security.expected-audience=smartroad-api",
        "smartroad.security.allowed-origins=http://localhost:5173"
})
class SignalementControllerTest {

    private static final String BASE_PATH = "/api/v1/signalements";
    private static final String SMARTROAD_ISSUER = "http://localhost:8180/realms/smartroad";
    private static final Instant CREATED_AT = Instant.parse("2026-04-21T09:00:00Z");
    private static final Instant CLOSED_AT = Instant.parse("2026-04-21T12:00:00Z");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private SignalementService signalementService;

    @Test
    void allEndpointsWithoutTokenReturnUnauthorized() throws Exception {
        String createPayload = objectMapper.writeValueAsString(validCreateRequest());
        String updatePayload = objectMapper.writeValueAsString(validUpdateRequest());

        mockMvc.perform(get(BASE_PATH))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get(BASE_PATH + "/42"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post(BASE_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(put(BASE_PATH + "/42")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatePayload))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post(BASE_PATH + "/42/close"))
                .andExpect(status().isUnauthorized());

        verifyNoInteractions(signalementService);
    }

    @Test
    void detectionWriteRoleReturnsForbiddenOnAllSignalementEndpoints() throws Exception {
        mockRoleJwt(
                "worker-token",
                "service-account-smartroad-ai-worker",
                SmartRoadRole.DETECTION_WRITE,
                "smartroad-ai-worker"
        );
        String createPayload = objectMapper.writeValueAsString(validCreateRequest());
        String updatePayload = objectMapper.writeValueAsString(validUpdateRequest());

        mockMvc.perform(get(BASE_PATH)
                        .header("Authorization", "Bearer worker-token"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get(BASE_PATH + "/42")
                        .header("Authorization", "Bearer worker-token"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer worker-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isForbidden());

        mockMvc.perform(put(BASE_PATH + "/42")
                        .header("Authorization", "Bearer worker-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatePayload))
                .andExpect(status().isForbidden());

        mockMvc.perform(post(BASE_PATH + "/42/close")
                        .header("Authorization", "Bearer worker-token"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(signalementService);
    }

    @Test
    void operatorRoleReturnsForbiddenOnWriteEndpoints() throws Exception {
        mockRoleJwt("operator-token", "operator1", SmartRoadRole.OPERATOR, "smartroad-web");
        String createPayload = objectMapper.writeValueAsString(validCreateRequest());
        String updatePayload = objectMapper.writeValueAsString(validUpdateRequest());

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer operator-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isForbidden());

        mockMvc.perform(put(BASE_PATH + "/42")
                        .header("Authorization", "Bearer operator-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatePayload))
                .andExpect(status().isForbidden());

        mockMvc.perform(post(BASE_PATH + "/42/close")
                        .header("Authorization", "Bearer operator-token"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(signalementService);
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"OPERATOR", "REPORT_MANAGER", "ADMIN"})
    void getEndpointsReturnOkForOperatorReportManagerAndAdmin(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");

        SignalementResponse item = buildResponse(42L, SignalementStatus.ACTIF, null);
        PageResponse<SignalementResponse> page = new PageResponse<>(
                List.of(item), 0, 20, 1, 1, true, true
        );
        when(signalementService.listSignalements(null, null, 0, 20)).thenReturn(page);
        when(signalementService.getSignalement(42L)).thenReturn(item);

        mockMvc.perform(get(BASE_PATH)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].id").value(42))
                .andExpect(jsonPath("$.content[0].matricule").value("48021|ب|6"));

        mockMvc.perform(get(BASE_PATH + "/42")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(42))
                .andExpect(jsonPath("$.statut").value(SignalementStatus.ACTIF.name()));
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"REPORT_MANAGER", "ADMIN"})
    void createReturnsCreatedForReportManagerAndAdmin(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");

        SignalementResponse created = buildResponse(42L, SignalementStatus.ACTIF, null);
        when(signalementService.create(any(SignalementCreateRequest.class), any(Authentication.class)))
                .thenReturn(created);

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validCreateRequest())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(42))
                .andExpect(jsonPath("$.matricule").value("48021|ب|6"))
                .andExpect(jsonPath("$.statut").value(SignalementStatus.ACTIF.name()));
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"REPORT_MANAGER", "ADMIN"})
    void updateAndCloseReturnOkForReportManagerAndAdmin(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");

        SignalementResponse updated = buildResponse(42L, SignalementStatus.ACTIF, null);
        SignalementResponse closed = buildResponse(42L, SignalementStatus.CLOS, CLOSED_AT);
        when(signalementService.update(eq(42L), any(SignalementUpdateRequest.class), any(Authentication.class)))
                .thenReturn(updated);
        when(signalementService.close(eq(42L), any(Authentication.class)))
                .thenReturn(closed);

        mockMvc.perform(put(BASE_PATH + "/42")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validUpdateRequest())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(42))
                .andExpect(jsonPath("$.statut").value(SignalementStatus.ACTIF.name()));

        mockMvc.perform(post(BASE_PATH + "/42/close")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(42))
                .andExpect(jsonPath("$.statut").value(SignalementStatus.CLOS.name()))
                .andExpect(jsonPath("$.closedAt").value(CLOSED_AT.toString()));
    }

    @Test
    void createWithInvalidPayloadReturnsBadRequestWithFieldErrors() throws Exception {
        mockRoleJwt("manager-token", "manager1", SmartRoadRole.REPORT_MANAGER, "smartroad-web");
        SignalementCreateRequest invalidRequest = new SignalementCreateRequest(
                "   ", null, null, null, null, "", null
        );

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer manager-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRequest)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.path").value(BASE_PATH))
                .andExpect(jsonPath("$.fieldErrors.length()").value(2))
                .andExpect(jsonPath("$.fieldErrors[*].field", containsInAnyOrder("matricule", "motif")));

        verifyNoInteractions(signalementService);
    }

    @Test
    void listWithInvalidStatutQueryParamReturnsBadRequest() throws Exception {
        mockRoleJwt("manager-token", "manager1", SmartRoadRole.REPORT_MANAGER, "smartroad-web");

        mockMvc.perform(get(BASE_PATH)
                        .param("statut", "INVALIDE")
                        .header("Authorization", "Bearer manager-token"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.message").value("Paramètre invalide : statut"))
                .andExpect(jsonPath("$.path").value(BASE_PATH))
                .andExpect(jsonPath("$.fieldErrors.length()").value(0));

        verifyNoInteractions(signalementService);
    }

    @Test
    void illegalArgumentFromServiceReturnsBadRequest() throws Exception {
        mockRoleJwt("manager-token", "manager1", SmartRoadRole.REPORT_MANAGER, "smartroad-web");
        when(signalementService.create(any(SignalementCreateRequest.class), any(Authentication.class)))
                .thenThrow(new IllegalArgumentException("Le matricule ne doit pas dépasser 32 caractères"));

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer manager-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validCreateRequest())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.message").value("Le matricule ne doit pas dépasser 32 caractères"))
                .andExpect(jsonPath("$.path").value(BASE_PATH))
                .andExpect(jsonPath("$.fieldErrors.length()").value(0));
    }

    @Test
    void signalementNotFoundReturnsNotFound() throws Exception {
        mockRoleJwt("manager-token", "manager1", SmartRoadRole.REPORT_MANAGER, "smartroad-web");
        when(signalementService.getSignalement(999L)).thenThrow(new SignalementNotFoundException(999L));

        mockMvc.perform(get(BASE_PATH + "/999")
                        .header("Authorization", "Bearer manager-token"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.message").value("Signalement introuvable : 999"))
                .andExpect(jsonPath("$.path").value(BASE_PATH + "/999"))
                .andExpect(jsonPath("$.fieldErrors.length()").value(0));
    }

    @Test
    void signalementAlreadyClosedAndActiveDuplicateReturnConflict() throws Exception {
        mockRoleJwt("manager-token", "manager1", SmartRoadRole.REPORT_MANAGER, "smartroad-web");

        when(signalementService.close(eq(42L), any(Authentication.class)))
                .thenThrow(new SignalementAlreadyClosedException(42L));

        mockMvc.perform(post(BASE_PATH + "/42/close")
                        .header("Authorization", "Bearer manager-token"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.error").value("Conflict"))
                .andExpect(jsonPath("$.message").value("Le signalement #42 est déjà clôturé"))
                .andExpect(jsonPath("$.path").value(BASE_PATH + "/42/close"))
                .andExpect(jsonPath("$.fieldErrors.length()").value(0));

        when(signalementService.create(any(SignalementCreateRequest.class), any(Authentication.class)))
                .thenThrow(new ActiveSignalementAlreadyExistsException("48021|ب|6"));

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer manager-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validCreateRequest())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.error").value("Conflict"))
                .andExpect(jsonPath("$.message").value("Un signalement actif existe déjà pour le matricule : 48021|ب|6"))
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

    private SignalementCreateRequest validCreateRequest() {
        return new SignalementCreateRequest(
                "48021|ب|6",
                "Dacia",
                "Logan",
                "BLANC",
                "VOITURE",
                "Véhicule volé",
                "signalements/ref.jpg"
        );
    }

    private SignalementUpdateRequest validUpdateRequest() {
        return new SignalementUpdateRequest(
                "48021|ب|6",
                "Dacia",
                "Sandero",
                "BLANC",
                "VOITURE",
                "Véhicule volé — mise à jour",
                "signalements/ref2.jpg"
        );
    }

    private SignalementResponse buildResponse(Long id, SignalementStatus statut, Instant closedAt) {
        return new SignalementResponse(
                id,
                "48021|ب|6",
                "Dacia",
                "Logan",
                "BLANC",
                "VOITURE",
                "Véhicule volé",
                statut,
                "signalements/ref.jpg",
                21L,
                CREATED_AT,
                closedAt
        );
    }
}
