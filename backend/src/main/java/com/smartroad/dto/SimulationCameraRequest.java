package com.smartroad.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record SimulationCameraRequest(
        @NotBlank @Size(max = 64) @Pattern(regexp = "[A-Za-z0-9_-]+") String id,
        @DecimalMin("-85.0") @DecimalMax("85.0") double latitude,
        @DecimalMin("-180.0") @DecimalMax("180.0") double longitude,
        @DecimalMin("0.1") @DecimalMax("100.0") double height,
        @DecimalMin("-360.0") @DecimalMax("360.0") double yaw,
        @DecimalMin("-90.0") @DecimalMax("90.0") double pitch,
        @DecimalMin("10.0") @DecimalMax("179.0") double fov
) { }
