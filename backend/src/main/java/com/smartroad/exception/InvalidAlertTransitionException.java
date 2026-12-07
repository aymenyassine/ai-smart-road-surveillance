package com.smartroad.exception;

import com.smartroad.domain.AlertStatus;

public class InvalidAlertTransitionException extends RuntimeException {

    private final Long alertId;
    private final AlertStatus currentStatus;
    private final AlertStatus targetStatus;

    public InvalidAlertTransitionException(Long alertId, AlertStatus currentStatus, AlertStatus targetStatus) {
        super("Transition d'alerte invalide pour #" + alertId + " : " + currentStatus + " -> " + targetStatus);
        this.alertId = alertId;
        this.currentStatus = currentStatus;
        this.targetStatus = targetStatus;
    }

    public Long getAlertId() {
        return alertId;
    }

    public AlertStatus getCurrentStatus() {
        return currentStatus;
    }

    public AlertStatus getTargetStatus() {
        return targetStatus;
    }
}
