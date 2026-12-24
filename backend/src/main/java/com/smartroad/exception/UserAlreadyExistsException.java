package com.smartroad.exception;

public class UserAlreadyExistsException extends RuntimeException {

    private final String login;

    public UserAlreadyExistsException(String login) {
        super("Un utilisateur existe déjà avec le login : " + login);
        this.login = login;
    }

    public String getLogin() {
        return login;
    }
}
