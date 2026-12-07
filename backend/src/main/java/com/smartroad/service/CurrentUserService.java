package com.smartroad.service;

import com.smartroad.domain.Utilisateur;
import com.smartroad.repository.UtilisateurRepository;
import com.smartroad.security.SmartRoadRole;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.EnumSet;
import java.util.List;
import java.util.Set;

@Service
public class CurrentUserService {

    private static final int MAX_LOGIN_LENGTH = 64;
    private static final int MAX_NAME_LENGTH = 80;
    private static final String KEYCLOAK_MANAGED_MARKER = "KEYCLOAK_MANAGED";
    private static final List<SmartRoadRole> HUMAN_ROLE_PRIORITY = List.of(
            SmartRoadRole.ADMIN,
            SmartRoadRole.OPERATOR,
            SmartRoadRole.REPORT_MANAGER
    );

    private final UtilisateurRepository utilisateurRepository;

    public CurrentUserService(UtilisateurRepository utilisateurRepository) {
        this.utilisateurRepository = utilisateurRepository;
    }

    @Transactional
    public Utilisateur resolveOrCreate(Authentication authentication) {
        if (authentication == null || authentication.getName() == null || authentication.getName().isBlank()) {
            throw new IllegalStateException("Utilisateur authentifié introuvable");
        }

        String login = truncate(authentication.getName().trim(), MAX_LOGIN_LENGTH);
        return utilisateurRepository.findByLogin(login)
                .orElseGet(() -> createUser(login, authentication));
    }

    private Utilisateur createUser(String login, Authentication authentication) {
        String nom = resolveClaim(authentication, "family_name", login);
        String prenom = resolveClaim(authentication, "given_name", login);
        SmartRoadRole role = resolveHumanRole(authentication);
        return utilisateurRepository.save(new Utilisateur(login, KEYCLOAK_MANAGED_MARKER, nom, prenom, role));
    }

    private String resolveClaim(Authentication authentication, String claimName, String fallback) {
        if (authentication instanceof JwtAuthenticationToken jwtAuth) {
            String value = jwtAuth.getToken().getClaimAsString(claimName);
            if (value != null && !value.isBlank()) {
                return truncate(value.trim(), MAX_NAME_LENGTH);
            }
        }
        return truncate(fallback, MAX_NAME_LENGTH);
    }

    private SmartRoadRole resolveHumanRole(Authentication authentication) {
        Set<SmartRoadRole> humanRoles = EnumSet.noneOf(SmartRoadRole.class);
        for (GrantedAuthority authority : authentication.getAuthorities()) {
            SmartRoadRole.fromAuthority(authority.getAuthority())
                    .filter(role -> role != SmartRoadRole.DETECTION_WRITE)
                    .ifPresent(humanRoles::add);
        }

        for (SmartRoadRole candidate : HUMAN_ROLE_PRIORITY) {
            if (humanRoles.contains(candidate)) {
                return candidate;
            }
        }
        return SmartRoadRole.OPERATOR;
    }

    private String truncate(String value, int maxLength) {
        if (value.length() <= maxLength) {
            return value;
        }
        return value.substring(0, maxLength);
    }
}
