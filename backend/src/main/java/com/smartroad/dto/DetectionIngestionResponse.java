package com.smartroad.dto;

import java.time.Instant;

public record DetectionIngestionResponse(
        Long detectionId,
        String eventId,
        String cameraId,
        Instant capturedAt,
        String matriculeLu,
        boolean duplicate,
        AlertSummaryResponse alert
) {
}
