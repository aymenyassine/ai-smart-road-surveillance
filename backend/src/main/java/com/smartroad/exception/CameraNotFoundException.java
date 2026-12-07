package com.smartroad.exception;

public class CameraNotFoundException extends RuntimeException {

    private final String cameraId;

    public CameraNotFoundException(String cameraId) {
        super("Caméra introuvable : " + cameraId);
        this.cameraId = cameraId;
    }

    public String getCameraId() {
        return cameraId;
    }
}
