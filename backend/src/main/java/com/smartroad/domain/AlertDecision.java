package com.smartroad.domain;

public enum AlertDecision {
    CONFIRMED,
    DISMISSED;

    public AlertStatus toAlertStatus() {
        return this == CONFIRMED ? AlertStatus.CONFIRMED : AlertStatus.DISMISSED;
    }
}
