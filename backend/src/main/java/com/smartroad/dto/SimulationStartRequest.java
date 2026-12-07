package com.smartroad.dto;

import com.smartroad.domain.SimulationRun;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SimulationStartRequest(
        @NotBlank(message = "Le scénario de simulation est obligatoire")
        @Size(max = SimulationRun.MAX_SCENARIO_LENGTH, message = "Le scénario ne doit pas dépasser 100 caractères")
        String scenario
) {
}
