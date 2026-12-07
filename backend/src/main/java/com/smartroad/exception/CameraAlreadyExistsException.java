package com.smartroad.exception;

public class CameraAlreadyExistsException extends RuntimeException {

    private final String cameraId;

    public CameraAlreadyExistsException(String cameraId) {
        super("Une caméra existe déjà avec l'identifiant : " + cameraId);
        this.cameraId = cameraId;
    }

    public String getCameraId() {
        return cameraId;
    }
}
