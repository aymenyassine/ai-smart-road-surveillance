package com.smartroad.dto;

public record SimulationVehicleResponse(
        String id,
        double latitude,
        double longitude,
        double angle,
        double length,
        String plate,
        String vtype
) {
}
