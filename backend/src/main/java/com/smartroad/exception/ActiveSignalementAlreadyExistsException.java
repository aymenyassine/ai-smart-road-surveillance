package com.smartroad.exception;

public class ActiveSignalementAlreadyExistsException extends RuntimeException {

    private final String matricule;

    public ActiveSignalementAlreadyExistsException(String matricule) {
        super("Un signalement actif existe déjà pour le matricule : " + matricule);
        this.matricule = matricule;
    }

    public String getMatricule() {
        return matricule;
    }
}
