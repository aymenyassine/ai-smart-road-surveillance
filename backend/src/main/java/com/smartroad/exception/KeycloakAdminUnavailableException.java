package com.smartroad.exception;

public class KeycloakAdminUnavailableException extends RuntimeException {

    public KeycloakAdminUnavailableException(String message) {
        super(message);
    }

    public KeycloakAdminUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
