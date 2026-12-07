package com.smartroad.dto;

import com.smartroad.domain.SignalementStatus;

public record SignalementSummaryResponse(
        Long id,
        String matricule,
        String marque,
        String modele,
        String couleur,
        String categorie,
        String motif,
        SignalementStatus statut,
        String photoRefKey
) {
}
