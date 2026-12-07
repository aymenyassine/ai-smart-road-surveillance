package com.smartroad.dto;

import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;

import java.time.Instant;

public record AlertDetailResponse(
        Long id,
        AlertType typeAlerte,
        AlertStatus statut,
        String decisionMotif,
        Long decidedBy,
        Instant decidedAt,
        Instant createdAt,
        DetectionSummaryResponse detection,
        SignalementSummaryResponse signalement
) {
}
