package com.smartroad.exception;

public class DetectionNotFoundException extends RuntimeException {

    private final Long detectionId;

    public DetectionNotFoundException(Long detectionId) {
        super("Détection introuvable : " + detectionId);
        this.detectionId = detectionId;
    }

    public Long getDetectionId() {
        return detectionId;
    }
}
