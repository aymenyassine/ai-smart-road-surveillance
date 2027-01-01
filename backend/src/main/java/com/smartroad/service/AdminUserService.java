package com.smartroad.service;

import com.smartroad.domain.AuditAction;
import com.smartroad.domain.Utilisateur;
import com.smartroad.dto.AdminUserCreateRequest;
import com.smartroad.dto.AdminUserResponse;
import com.smartroad.exception.UserAlreadyExistsException;
import com.smartroad.repository.UtilisateurRepository;
import com.smartroad.security.SmartRoadRole;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class AdminUserService {

    private static final String KEYCLOAK_MANAGED_MARKER = "KEYCLOAK_MANAGED";

    private final UtilisateurRepository utilisateurRepository;
    private final KeycloakAdminClient keycloakAdminClient;
    private final CurrentUserService currentUserService;
    private final AuditLogService auditLogService;

    public AdminUserService(
            UtilisateurRepository utilisateurRepository,
            KeycloakAdminClient keycloakAdminClient,
            CurrentUserService currentUserService,
            AuditLogService auditLogService
    ) {
        this.utilisateurRepository = utilisateurRepository;
        this.keycloakAdminClient = keycloakAdminClient;
        this.currentUserService = currentUserService;
        this.auditLogService = auditLogService;
    }

    @Transactional(readOnly = true)
    public List<AdminUserResponse> listUsers() {
        return utilisateurRepository.findAllByOrderByCreatedAtDesc().stream()
                .map(AdminUserResponse::from)
                .toList();
    }

    @Transactional
    public AdminUserResponse createUser(AdminUserCreateRequest request, Authentication authentication) {
        if (request.role() == null || request.role() == SmartRoadRole.DETECTION_WRITE) {
            throw new IllegalArgumentException(
                    "Le rôle DETECTION_WRITE est réservé aux comptes techniques et ne peut pas être attribué"
            );
        }

        String login = request.login().trim();
        String nom = request.nom().trim();
        String prenom = request.prenom().trim();
        String email = (request.email() == null || request.email().isBlank()) ? null : request.email().trim();

        utilisateurRepository.findByLogin(login).ifPresent(existing -> {
            throw new UserAlreadyExistsException(login);
        });

        Utilisateur admin = currentUserService.resolveOrCreate(authentication);
        String keycloakUserId = keycloakAdminClient.createUserWithRole(
                login,
                prenom,
                nom,
                email,
                request.password(),
                request.temporaryPassword(),
                request.role()
        );

        try {
            Utilisateur saved = utilisateurRepository.save(
                    new Utilisateur(login, KEYCLOAK_MANAGED_MARKER, nom, prenom, request.role())
            );
            auditLogService.record(
                    admin.getId(),
                    AuditAction.USER_CREATED,
                    "USER:" + login,
                    "role=" + request.role()
            );
            return AdminUserResponse.from(saved);
        } catch (RuntimeException ex) {
            keycloakAdminClient.deleteUserQuietly(keycloakUserId);
            throw ex;
        }
    }
}
