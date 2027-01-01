package com.smartroad.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartroad.config.SecurityConfig;
import com.smartroad.domain.AuditAction;
import com.smartroad.domain.AuditLog;
import com.smartroad.domain.Utilisateur;
import com.smartroad.dto.AdminUserCreateRequest;
import com.smartroad.exception.GlobalExceptionHandler;
import com.smartroad.exception.KeycloakAdminUnavailableException;
import com.smartroad.exception.UserAlreadyExistsException;
import com.smartroad.repository.AuditLogRepository;
import com.smartroad.repository.UtilisateurRepository;
import com.smartroad.security.SmartRoadRole;
import com.smartroad.service.AdminUserService;
import com.smartroad.service.AuditLogService;
import com.smartroad.service.CurrentUserService;
import com.smartroad.service.KeycloakAdminClient;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.nullable;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = AdminUserController.class)
@Import({
        SecurityConfig.class,
        GlobalExceptionHandler.class,
        AdminUserService.class,
        CurrentUserService.class,
        AuditLogService.class
})
@TestPropertySource(properties = {
        "smartroad.security.issuer-uri=http://localhost:8180/realms/smartroad",
        "smartroad.security.jwk-set-uri=http://localhost:8180/realms/smartroad/protocol/openid-connect/certs",
        "smartroad.security.expected-audience=smartroad-api",
        "smartroad.security.allowed-origins=http://localhost:5173"
})
class AdminUserControllerTest {

    private static final String BASE_PATH = "/api/v1/admin/users";
    private static final String SMARTROAD_ISSUER = "http://localhost:8180/realms/smartroad";
    private static final Instant CREATED_AT = Instant.parse("2026-05-01T10:00:00Z");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private KeycloakAdminClient keycloakAdminClient;

    @MockitoBean
    private UtilisateurRepository utilisateurRepository;

    @MockitoBean
    private AuditLogRepository auditLogRepository;

    @Test
    void unauthenticatedRequestsReturnUnauthorized() throws Exception {
        mockMvc.perform(get(BASE_PATH))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post(BASE_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validCreateRequest("operator2", SmartRoadRole.OPERATOR))))
                .andExpect(status().isUnauthorized());

        verifyNoInteractions(keycloakAdminClient, utilisateurRepository, auditLogRepository);
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"OPERATOR", "REPORT_MANAGER"})
    void nonAdminRolesReturnForbiddenOnGetAndPost(SmartRoadRole role) throws Exception {
        String token = role.name().toLowerCase() + "-token";
        mockRoleJwt(token, role.name().toLowerCase() + "1", role, "smartroad-web");

        mockMvc.perform(get(BASE_PATH)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validCreateRequest("operator2", SmartRoadRole.OPERATOR))))
                .andExpect(status().isForbidden());

        verifyNoInteractions(keycloakAdminClient, utilisateurRepository, auditLogRepository);
    }

    @Test
    void listUsersReturnsOkForAdmin() throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");
        Utilisateur user = buildUtilisateur(10L, "operator1", "Alami", "Sara", SmartRoadRole.OPERATOR);
        when(utilisateurRepository.findAllByOrderByCreatedAtDesc()).thenReturn(List.of(user));

        mockMvc.perform(get(BASE_PATH)
                        .header("Authorization", "Bearer admin-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(10))
                .andExpect(jsonPath("$[0].login").value("operator1"))
                .andExpect(jsonPath("$[0].role").value("OPERATOR"))
                .andExpect(jsonPath("$[0].actif").value(true));
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"OPERATOR", "REPORT_MANAGER", "ADMIN"})
    void createUserWithAllowedRolesReturnsCreatedAndAudits(SmartRoadRole targetRole) throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");

        String newLogin = "user-" + targetRole.name().toLowerCase();
        Utilisateur adminUser = buildUtilisateur(1L, "admin1", "Admin", "Root", SmartRoadRole.ADMIN);
        Utilisateur savedUser = buildUtilisateur(42L, newLogin, "Bennani", "Youssef", targetRole);

        when(utilisateurRepository.findByLogin("admin1")).thenReturn(Optional.of(adminUser));
        when(utilisateurRepository.findByLogin(newLogin)).thenReturn(Optional.empty());
        when(keycloakAdminClient.createUserWithRole(
                eq(newLogin),
                eq("Youssef"),
                eq("Bennani"),
                eq(newLogin + "@smartroad.local"),
                eq("StrongPass123!"),
                eq(true),
                eq(targetRole)
        )).thenReturn("kc-uuid-42");
        when(utilisateurRepository.save(any(Utilisateur.class))).thenReturn(savedUser);
        when(auditLogRepository.save(any(AuditLog.class))).thenAnswer(inv -> inv.getArgument(0));

        AdminUserCreateRequest request = validCreateRequest(newLogin, targetRole);

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(42))
                .andExpect(jsonPath("$.login").value(newLogin))
                .andExpect(jsonPath("$.nom").value("Bennani"))
                .andExpect(jsonPath("$.prenom").value("Youssef"))
                .andExpect(jsonPath("$.role").value(targetRole.name()))
                .andExpect(jsonPath("$.actif").value(true));

        ArgumentCaptor<Utilisateur> userCaptor = ArgumentCaptor.forClass(Utilisateur.class);
        verify(utilisateurRepository).save(userCaptor.capture());
        assertThat(userCaptor.getValue().getLogin()).isEqualTo(newLogin);
        assertThat(userCaptor.getValue().getPasswordHash()).isEqualTo("KEYCLOAK_MANAGED");
        assertThat(userCaptor.getValue().getRole()).isEqualTo(targetRole);

        ArgumentCaptor<AuditLog> auditCaptor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(auditCaptor.capture());
        assertThat(auditCaptor.getValue().getUserId()).isEqualTo(1L);
        assertThat(auditCaptor.getValue().getAction()).isEqualTo(AuditAction.USER_CREATED);
        assertThat(auditCaptor.getValue().getCible()).isEqualTo("USER:" + newLogin);
        assertThat(auditCaptor.getValue().getDetails()).isEqualTo("role=" + targetRole.name());
    }

    @Test
    void createUserWithDetectionWriteRoleReturnsBadRequest() throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");
        AdminUserCreateRequest request = validCreateRequest("worker-user", SmartRoadRole.DETECTION_WRITE);

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"));

        verifyNoInteractions(keycloakAdminClient, auditLogRepository);
    }

    @Test
    void createUserWithInvalidLoginAndShortPasswordReturnsBadRequest() throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");
        AdminUserCreateRequest invalidRequest = new AdminUserCreateRequest(
                "bad login!",
                "Bennani",
                "Youssef",
                "youssef@smartroad.local",
                "short",
                SmartRoadRole.OPERATOR,
                false
        );

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRequest)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.fieldErrors.length()").value(2))
                .andExpect(jsonPath("$.fieldErrors[*].field", containsInAnyOrder("login", "password")));

        verifyNoInteractions(keycloakAdminClient, utilisateurRepository, auditLogRepository);
    }

    @Test
    void createUserWhenLoginAlreadyExistsInDbReturnsConflict() throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");
        Utilisateur existing = buildUtilisateur(7L, "operator1", "Alami", "Sara", SmartRoadRole.OPERATOR);
        when(utilisateurRepository.findByLogin("operator1")).thenReturn(Optional.of(existing));

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validCreateRequest("operator1", SmartRoadRole.OPERATOR))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.error").value("Conflict"));

        verifyNoInteractions(keycloakAdminClient, auditLogRepository);
    }

    @Test
    void createUserWhenLoginAlreadyExistsInKeycloakReturnsConflict() throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");
        Utilisateur adminUser = buildUtilisateur(1L, "admin1", "Admin", "Root", SmartRoadRole.ADMIN);
        when(utilisateurRepository.findByLogin("admin1")).thenReturn(Optional.of(adminUser));
        when(utilisateurRepository.findByLogin("operator2")).thenReturn(Optional.empty());
        when(keycloakAdminClient.createUserWithRole(
                anyString(), anyString(), anyString(), nullable(String.class), anyString(), anyBoolean(), any(SmartRoadRole.class)
        )).thenThrow(new UserAlreadyExistsException("operator2"));

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validCreateRequest("operator2", SmartRoadRole.OPERATOR))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409));

        verifyNoInteractions(auditLogRepository);
    }

    @Test
    void createUserWhenKeycloakAdminUnavailableReturnsServiceUnavailable() throws Exception {
        mockRoleJwt("admin-token", "admin1", SmartRoadRole.ADMIN, "smartroad-web");
        Utilisateur adminUser = buildUtilisateur(1L, "admin1", "Admin", "Root", SmartRoadRole.ADMIN);
        when(utilisateurRepository.findByLogin("admin1")).thenReturn(Optional.of(adminUser));
        when(utilisateurRepository.findByLogin("operator2")).thenReturn(Optional.empty());
        when(keycloakAdminClient.createUserWithRole(
                anyString(), anyString(), anyString(), nullable(String.class), anyString(), anyBoolean(), any(SmartRoadRole.class)
        )).thenThrow(new KeycloakAdminUnavailableException("Keycloak Admin indisponible"));

        mockMvc.perform(post(BASE_PATH)
                        .header("Authorization", "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validCreateRequest("operator2", SmartRoadRole.OPERATOR))))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value(503))
                .andExpect(jsonPath("$.error").value("Service Unavailable"));

        verifyNoInteractions(auditLogRepository);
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

    private AdminUserCreateRequest validCreateRequest(String login, SmartRoadRole role) {
        return new AdminUserCreateRequest(
                login,
                "Bennani",
                "Youssef",
                login + "@smartroad.local",
                "StrongPass123!",
                role,
                true
        );
    }

    private Utilisateur buildUtilisateur(Long id, String login, String nom, String prenom, SmartRoadRole role) {
        Utilisateur utilisateur = new Utilisateur(login, "KEYCLOAK_MANAGED", nom, prenom, role);
        ReflectionTestUtils.setField(utilisateur, "id", id);
        ReflectionTestUtils.setField(utilisateur, "createdAt", CREATED_AT);
        return utilisateur;
    }
}
