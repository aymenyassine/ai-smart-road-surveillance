package com.smartroad.dto;

import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;

import java.time.Instant;

public record AlertSummaryResponse(
        Long alertId,
        Long signalementId,
        AlertType typeAlerte,
        AlertStatus statut,
        Instant createdAt
) {
}
