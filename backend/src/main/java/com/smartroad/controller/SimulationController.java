package com.smartroad.controller;

import com.smartroad.dto.PageResponse;
import com.smartroad.dto.SimulationRunResponse;
import com.smartroad.dto.SimulationStartRequest;
import com.smartroad.dto.SimulationVehiclesResponse;
import com.smartroad.service.SimulationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/simulation")
public class SimulationController {

    private final SimulationService simulationService;

    public SimulationController(SimulationService simulationService) {
        this.simulationService = simulationService;
    }

    @GetMapping("/status")
    public SimulationRunResponse getStatus() {
        return simulationService.getCurrentRun();
    }

    @GetMapping("/vehicles")
    public SimulationVehiclesResponse getVehicles() {
        return simulationService.getLiveVehicles();
    }

    @GetMapping("/runs")
    public PageResponse<SimulationRunResponse> listRuns(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return simulationService.listRuns(page, size);
    }

    @PostMapping("/start")
    public ResponseEntity<SimulationRunResponse> start(
            @Valid @RequestBody SimulationStartRequest request,
            Authentication authentication
    ) {
        SimulationRunResponse created = simulationService.start(request, authentication);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PostMapping("/pause")
    public SimulationRunResponse pause(Authentication authentication) {
        return simulationService.pause(authentication);
    }

    @PostMapping("/resume")
    public SimulationRunResponse resume(Authentication authentication) {
        return simulationService.resume(authentication);
    }

    @PostMapping("/stop")
    public SimulationRunResponse stop(Authentication authentication) {
        return simulationService.stop(authentication);
    }
}
