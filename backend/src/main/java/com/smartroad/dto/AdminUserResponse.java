package com.smartroad.dto;

import com.smartroad.domain.Utilisateur;
import com.smartroad.security.SmartRoadRole;

import java.time.Instant;

public record AdminUserResponse(
        Long id,
        String login,
        String nom,
        String prenom,
        SmartRoadRole role,
        boolean actif,
        Instant createdAt
) {
    public static AdminUserResponse from(Utilisateur utilisateur) {
        return new AdminUserResponse(
                utilisateur.getId(),
                utilisateur.getLogin(),
                utilisateur.getNom(),
                utilisateur.getPrenom(),
                utilisateur.getRole(),
                utilisateur.isActif(),
                utilisateur.getCreatedAt()
        );
    }
}
