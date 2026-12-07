package com.smartroad.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public record DetectionIngestionRequest(
        @NotBlank @Size(max = 64) String eventId,
        @NotBlank @Size(max = 64) String cameraId,
        @NotNull Instant capturedAt,
        @Size(max = 32) String matriculeLu,
        @Size(max = 32) String categorieIa,
        @Size(max = 32) String couleurIa,
        @DecimalMin("0.0") @DecimalMax("1.0") Double confianceYolo,
        @DecimalMin("0.0") @DecimalMax("1.0") Double confianceOcr,
        @NotBlank @Size(max = 255) String imageS3Key
) {
}
