package com.smartroad.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SignalementCreateRequest(
        @NotBlank @Size(max = 64) String matricule,
        @Size(max = 64) String marque,
        @Size(max = 64) String modele,
        @Size(max = 32) String couleur,
        @Size(max = 32) String categorie,
        @NotBlank @Size(max = 2000) String motif,
        @Size(max = 255) String photoRefKey
) {
}
