package com.smartroad.dto;

import com.smartroad.domain.SignalementStatus;

import java.time.Instant;

public record SignalementResponse(
        Long id,
        String matricule,
        String marque,
        String modele,
        String couleur,
        String categorie,
        String motif,
        SignalementStatus statut,
        String photoRefKey,
        Long createdBy,
        Instant createdAt,
        Instant closedAt
) {
}
