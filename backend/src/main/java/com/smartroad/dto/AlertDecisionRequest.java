package com.smartroad.dto;

import com.smartroad.domain.AlertDecision;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record AlertDecisionRequest(
        @NotNull AlertDecision decision,
        @NotBlank @Size(max = 1000) String motif
) {
}
