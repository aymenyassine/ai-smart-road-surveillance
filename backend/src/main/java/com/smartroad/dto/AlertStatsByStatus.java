package com.smartroad.dto;

public record AlertStatsByStatus(
        long newAlerts,
        long underReview,
        long confirmed,
        long dismissed
) {
}
