package com.smartroad.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;

public record SimulationStartRequest(
        @DecimalMin("-85.0") @DecimalMax("85.0") double latitude,
        @DecimalMin("-180.0") @DecimalMax("180.0") double longitude,
        @Min(250) @Max(1500) int radiusMeters,
        @Min(1) @Max(50) int vehicleCount,
        @NotEmpty @Size(max = 8) List<@Valid SimulationCameraRequest> cameras
) { }
