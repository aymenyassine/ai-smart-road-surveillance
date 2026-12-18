package com.smartroad.exception;

public class SimulationServiceUnavailableException extends RuntimeException {
    public SimulationServiceUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }

    public SimulationServiceUnavailableException(String message) {
        super(message);
    }
}
