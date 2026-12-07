package com.smartroad.dto;

public record AlertStatsByType(
        long vehicleMatch,
        long attributeMismatch,
        long lowConfidence
) {
}
