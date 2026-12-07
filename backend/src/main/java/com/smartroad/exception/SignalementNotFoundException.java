package com.smartroad.exception;

public class SignalementNotFoundException extends RuntimeException {

    private final Long signalementId;

    public SignalementNotFoundException(Long signalementId) {
        super("Signalement introuvable : " + signalementId);
        this.signalementId = signalementId;
    }

    public Long getSignalementId() {
        return signalementId;
    }
}
