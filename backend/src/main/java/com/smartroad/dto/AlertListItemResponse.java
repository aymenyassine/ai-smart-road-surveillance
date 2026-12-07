package com.smartroad.dto;

import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;

import java.time.Instant;

public record AlertListItemResponse(
        Long id,
        AlertType typeAlerte,
        AlertStatus statut,
        Instant createdAt,
        Long detectionId,
        String matriculeLu,
        String cameraId,
        String cameraNom,
        Double confianceOcr,
        Long signalementId,
        Long decidedBy,
        Instant decidedAt
) {
}
