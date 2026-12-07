package com.smartroad.dto;

import com.smartroad.domain.SimulationState;

import java.time.Instant;

public record SimulationRunResponse(
        Long id,
        String scenario,
        SimulationState etat,
        Long startedBy,
        Instant startedAt,
        Instant stoppedAt
) {
}
