package com.smartroad.dto;

import java.util.List;

public record SimulationVehiclesResponse(
        double time,
        boolean finished,
        List<SimulationVehicleResponse> vehicles
) {
    public SimulationVehiclesResponse {
        vehicles = vehicles == null ? List.of() : List.copyOf(vehicles);
    }
}
