package com.smartroad.dto;

import java.time.Instant;

public record DetectionSummaryResponse(
        Long id,
        String eventId,
        String cameraId,
        String cameraNom,
        Instant capturedAt,
        String matriculeLu,
        String categorieIa,
        String couleurIa,
        Double confianceYolo,
        Double confianceOcr,
        String imageS3Key
) {
}
