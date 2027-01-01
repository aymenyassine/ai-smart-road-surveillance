package com.smartroad.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartroad.config.KeycloakAdminProperties;
import com.smartroad.exception.KeycloakAdminUnavailableException;
import com.smartroad.exception.UserAlreadyExistsException;
import com.smartroad.security.SmartRoadRole;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;

@Service
public class KeycloakAdminClient {

    private static final Logger log = LoggerFactory.getLogger(KeycloakAdminClient.class);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(10);

    private final ObjectMapper objectMapper;
    private final KeycloakAdminProperties properties;
    private final HttpClient httpClient;

    public KeycloakAdminClient(ObjectMapper objectMapper, KeycloakAdminProperties properties) {
        this.objectMapper = objectMapper;
        this.properties = properties;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    public String createUserWithRole(
            String login,
            String firstName,
            String lastName,
            String email,
            String password,
            boolean temporaryPassword,
            SmartRoadRole role
    ) {
        String token = fetchAdminToken();
        String userId = createUser(token, login, firstName, lastName, email, password, temporaryPassword);
        try {
            KeycloakRoleRepresentation roleRep = fetchRealmRole(token, role);
            assignRealmRole(token, userId, roleRep);
            return userId;
        } catch (RuntimeException ex) {
            deleteUserQuietly(userId);
            throw ex;
        }
    }

    public void deleteUserQuietly(String userId) {
        if (userId == null || userId.isBlank()) {
            return;
        }
        try {
            String token = fetchAdminToken();
            URI uri = buildUri("/admin/realms/" + encodeSegment(properties.realm())
                    + "/users/" + encodeSegment(userId));
            HttpRequest request = HttpRequest.newBuilder(uri)
                    .timeout(REQUEST_TIMEOUT)
                    .header("Authorization", "Bearer " + token)
                    .DELETE()
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.warn("Échec de la suppression compensatoire Keycloak pour userId={} (HTTP {})",
                        userId, response.statusCode());
            }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            log.warn("Suppression compensatoire Keycloak interrompue pour userId={}", userId);
        } catch (RuntimeException | IOException ex) {
            log.warn("Impossible de supprimer l'utilisateur Keycloak userId={} lors de la compensation : {}",
                    userId, ex.getMessage());
        }
    }

    private String fetchAdminToken() {
        String formBody = buildTokenFormBody();
        URI tokenUri = buildUri("/realms/" + encodeSegment(properties.adminRealm())
                + "/protocol/openid-connect/token");
        HttpRequest request = HttpRequest.newBuilder(tokenUri)
                .timeout(REQUEST_TIMEOUT)
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(formBody))
                .build();
        HttpResponse<String> response = send(request, "authentification Keycloak Admin");
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new KeycloakAdminUnavailableException(
                    "Authentification Keycloak Admin refusée (HTTP " + response.statusCode() + ")"
            );
        }
        try {
            KeycloakTokenResponse payload = objectMapper.readValue(response.body(), KeycloakTokenResponse.class);
            if (payload == null || payload.accessToken() == null || payload.accessToken().isBlank()) {
                throw new KeycloakAdminUnavailableException("Jeton Keycloak Admin absent de la réponse");
            }
            return payload.accessToken();
        } catch (IOException ex) {
            throw new KeycloakAdminUnavailableException("Réponse de jeton Keycloak Admin illisible", ex);
        }
    }

    private String buildTokenFormBody() {
        if (!properties.clientSecret().isBlank()) {
            return "grant_type=client_credentials"
                    + "&client_id=" + encodeForm(properties.clientId())
                    + "&client_secret=" + encodeForm(properties.clientSecret());
        }
        if (!properties.username().isBlank() && !properties.password().isBlank()) {
            return "grant_type=password"
                    + "&client_id=" + encodeForm(properties.clientId())
                    + "&username=" + encodeForm(properties.username())
                    + "&password=" + encodeForm(properties.password());
        }
        throw new KeycloakAdminUnavailableException(
                "Identifiants Keycloak Admin non configurés (clientSecret ou username/password requis)"
        );
    }

    private String createUser(
            String token,
            String login,
            String firstName,
            String lastName,
            String email,
            String password,
            boolean temporaryPassword
    ) {
        String normalizedEmail = (email == null || email.isBlank()) ? null : email.trim();
        Boolean emailVerified = normalizedEmail != null ? Boolean.TRUE : null;
        KeycloakUserRepresentation payload = new KeycloakUserRepresentation(
                login,
                firstName,
                lastName,
                normalizedEmail,
                true,
                emailVerified,
                List.of(new KeycloakCredentialRepresentation("password", password, temporaryPassword))
        );
        URI uri = buildUri("/admin/realms/" + encodeSegment(properties.realm()) + "/users");
        HttpRequest request = HttpRequest.newBuilder(uri)
                .timeout(REQUEST_TIMEOUT)
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(writeJson(payload)))
                .build();
        HttpResponse<String> response = send(request, "création d'utilisateur Keycloak");
        if (response.statusCode() == 409) {
            throw new UserAlreadyExistsException(login);
        }
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new KeycloakAdminUnavailableException(
                    "Création de l'utilisateur Keycloak refusée (HTTP " + response.statusCode() + ")"
            );
        }
        return extractCreatedUserId(response);
    }

    private String extractCreatedUserId(HttpResponse<String> response) {
        String location = response.headers().firstValue("Location").orElse("");
        if (location.isBlank()) {
            throw new KeycloakAdminUnavailableException("En-tête Location absent après création Keycloak");
        }
        String trimmed = location.endsWith("/") ? location.substring(0, location.length() - 1) : location;
        int lastSlash = trimmed.lastIndexOf('/');
        String userId = lastSlash >= 0 ? trimmed.substring(lastSlash + 1) : trimmed;
        if (userId.isBlank()) {
            throw new KeycloakAdminUnavailableException("Identifiant utilisateur Keycloak introuvable dans Location");
        }
        return userId;
    }

    private KeycloakRoleRepresentation fetchRealmRole(String token, SmartRoadRole role) {
        URI uri = buildUri("/admin/realms/" + encodeSegment(properties.realm())
                + "/roles/" + encodeSegment(role.name()));
        HttpRequest request = HttpRequest.newBuilder(uri)
                .timeout(REQUEST_TIMEOUT)
                .header("Authorization", "Bearer " + token)
                .GET()
                .build();
        HttpResponse<String> response = send(request, "lecture du rôle Keycloak " + role.name());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new KeycloakAdminUnavailableException(
                    "Impossible de récupérer le rôle Keycloak " + role.name() + " (HTTP " + response.statusCode() + ")"
            );
        }
        try {
            KeycloakRoleRepresentation roleRep = objectMapper.readValue(
                    response.body(), KeycloakRoleRepresentation.class
            );
            if (roleRep == null || roleRep.id() == null || roleRep.name() == null) {
                throw new KeycloakAdminUnavailableException("Représentation du rôle Keycloak invalide");
            }
            return roleRep;
        } catch (IOException ex) {
            throw new KeycloakAdminUnavailableException("Réponse de rôle Keycloak illisible", ex);
        }
    }

    private void assignRealmRole(String token, String userId, KeycloakRoleRepresentation roleRep) {
        URI uri = buildUri("/admin/realms/" + encodeSegment(properties.realm())
                + "/users/" + encodeSegment(userId) + "/role-mappings/realm");
        HttpRequest request = HttpRequest.newBuilder(uri)
                .timeout(REQUEST_TIMEOUT)
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(writeJson(List.of(roleRep))))
                .build();
        HttpResponse<String> response = send(request, "assignation du rôle Keycloak");
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new KeycloakAdminUnavailableException(
                    "Assignation du rôle Keycloak refusée (HTTP " + response.statusCode() + ")"
            );
        }
    }

    private HttpResponse<String> send(HttpRequest request, String operation) {
        try {
            return httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        } catch (IOException ex) {
            throw new KeycloakAdminUnavailableException("Keycloak Admin indisponible lors de : " + operation, ex);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new KeycloakAdminUnavailableException("Opération Keycloak Admin interrompue : " + operation, ex);
        }
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (IOException ex) {
            throw new IllegalStateException("Sérialisation JSON impossible", ex);
        }
    }

    private URI buildUri(String path) {
        String base = properties.baseUrl().replaceAll("/+$", "");
        return URI.create(base + path);
    }

    private static String encodeForm(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private static String encodeSegment(String segment) {
        return URLEncoder.encode(segment, StandardCharsets.UTF_8).replace("+", "%20");
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record KeycloakTokenResponse(@JsonProperty("access_token") String accessToken) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    private record KeycloakUserRepresentation(
            String username,
            String firstName,
            String lastName,
            String email,
            boolean enabled,
            Boolean emailVerified,
            List<KeycloakCredentialRepresentation> credentials
    ) {
    }

    private record KeycloakCredentialRepresentation(
            String type,
            String value,
            boolean temporary
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record KeycloakRoleRepresentation(
            String id,
            String name
    ) {
    }
}
