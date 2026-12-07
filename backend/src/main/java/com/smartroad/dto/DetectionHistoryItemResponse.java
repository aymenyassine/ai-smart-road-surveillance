package com.smartroad.dto;

import java.time.Instant;

public record DetectionHistoryItemResponse(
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
        Instant createdAt,
        String marqueIa,
        String modeleIa,
        Double confianceMarque
) {

    public DetectionHistoryItemResponse(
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
            Instant createdAt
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
                createdAt,
                null,
                null,
                null
        );
    }
}
