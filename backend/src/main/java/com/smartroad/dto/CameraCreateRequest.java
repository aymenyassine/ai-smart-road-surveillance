package com.smartroad.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CameraCreateRequest(
        @NotBlank
        @Size(max = 64)
        @Pattern(
                regexp = "^[A-Za-z0-9_-]+$",
                message = "L'identifiant caméra ne doit contenir que des lettres, chiffres, '-' ou '_'"
        )
        String id,
        @NotBlank
        @Size(max = 100)
        String nom,
        @NotNull
        @DecimalMin("-90.0")
        @DecimalMax("90.0")
        Double latitude,
        @NotNull
        @DecimalMin("-180.0")
        @DecimalMax("180.0")
        Double longitude,
        @DecimalMin("0.1")
        @DecimalMax("100.0")
        Double hauteur,
        @DecimalMin("-360.0")
        @DecimalMax("360.0")
        Double yaw,
        @DecimalMin("-90.0")
        @DecimalMax("90.0")
        Double pitch,
        @DecimalMin("10.0")
        @DecimalMax("179.0")
        Double fov,
        Boolean active
) {
}
