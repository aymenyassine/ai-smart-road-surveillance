package com.smartroad.exception;

import com.smartroad.domain.SimulationState;

public class InvalidSimulationStateException extends RuntimeException {

    private final Long runId;
    private final SimulationState currentState;
    private final SimulationState targetState;

    public InvalidSimulationStateException(String message) {
        super(message);
        this.runId = null;
        this.currentState = null;
        this.targetState = null;
    }

    public InvalidSimulationStateException(Long runId, SimulationState currentState, SimulationState targetState) {
        super("Transition de simulation invalide pour #" + runId + " : " + currentState + " -> " + targetState);
        this.runId = runId;
        this.currentState = currentState;
        this.targetState = targetState;
    }

    public Long getRunId() {
        return runId;
    }

    public SimulationState getCurrentState() {
        return currentState;
    }

    public SimulationState getTargetState() {
        return targetState;
    }
}
