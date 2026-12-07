package com.smartroad.exception;

public class SignalementAlreadyClosedException extends RuntimeException {

    private final Long signalementId;

    public SignalementAlreadyClosedException(Long signalementId) {
        super(signalementId != null
                ? "Le signalement #" + signalementId + " est déjà clôturé"
                : "Le signalement est déjà clôturé");
        this.signalementId = signalementId;
    }

    public Long getSignalementId() {
        return signalementId;
    }
}
