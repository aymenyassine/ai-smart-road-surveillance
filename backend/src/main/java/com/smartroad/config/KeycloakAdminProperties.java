package com.smartroad.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "smartroad.keycloak-admin")
public record KeycloakAdminProperties(
        String baseUrl,
        String realm,
        String adminRealm,
        String clientId,
        String clientSecret,
        String username,
        String password
) {
    public KeycloakAdminProperties {
        baseUrl = defaultIfBlank(baseUrl, "http://localhost:8180");
        realm = defaultIfBlank(realm, "smartroad");
        adminRealm = defaultIfBlank(adminRealm, "master");
        clientId = defaultIfBlank(clientId, "admin-cli");
        clientSecret = clientSecret == null ? "" : clientSecret.trim();
        username = defaultIfBlank(username, "admin");
        password = password == null ? "" : password;
    }

    private static String defaultIfBlank(String value, String defaultValue) {
        return (value == null || value.isBlank()) ? defaultValue : value.trim();
    }

    @Override
    public String toString() {
        return "KeycloakAdminProperties[baseUrl=" + baseUrl
                + ", realm=" + realm
                + ", adminRealm=" + adminRealm
                + ", clientId=" + clientId
                + ", clientSecret=<redacted>"
                + ", username=" + username
                + ", password=<redacted>]";
    }
}
