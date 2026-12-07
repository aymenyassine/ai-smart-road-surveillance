package com.smartroad.mapper;

import com.smartroad.domain.SimulationRun;
import com.smartroad.dto.SimulationRunResponse;
import org.springframework.stereotype.Component;

@Component
public class SimulationMapper {

    public SimulationRunResponse toResponse(SimulationRun run) {
        return new SimulationRunResponse(
                run.getId(),
                run.getScenario(),
                run.getEtat(),
                run.getStartedBy(),
                run.getStartedAt(),
                run.getStoppedAt()
        );
    }
}
