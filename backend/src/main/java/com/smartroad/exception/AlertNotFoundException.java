package com.smartroad.exception;

public class AlertNotFoundException extends RuntimeException {

    private final Long alertId;

    public AlertNotFoundException(Long alertId) {
        super("Alerte introuvable : " + alertId);
        this.alertId = alertId;
    }

    public Long getAlertId() {
        return alertId;
    }
}
