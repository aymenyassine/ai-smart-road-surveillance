package com.smartroad.dto;

import java.time.Instant;

public record DashboardStatsResponse(
        long totalDetections,
        long totalAlertes,
        long totalSignalements,
        long activeSignalements,
        long closedSignalements,
        AlertStatsByStatus alertesByStatus,
        AlertStatsByType alertesByType,
        Instant generatedAt
) {
}
