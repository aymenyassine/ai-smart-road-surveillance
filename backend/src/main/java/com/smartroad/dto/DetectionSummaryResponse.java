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
        String imageS3Key,
        String marqueIa,
        String modeleIa,
        Double confianceMarque
) {

    public DetectionSummaryResponse(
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
        this(
                id,
                eventId,
                cameraId,
                cameraNom,
                capturedAt,
                matriculeLu,
                categorieIa,
                couleurIa,
                confianceYolo,
                confianceOcr,
                imageS3Key,
                null,
                null,
                null
        );
    }
}
