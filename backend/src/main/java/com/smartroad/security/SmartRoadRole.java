package com.smartroad.security;

import java.util.Optional;

public enum SmartRoadRole {
    ADMIN,
    REPORT_MANAGER,
    OPERATOR,
    DETECTION_WRITE;

    private static final String AUTHORITY_PREFIX = "ROLE_";

    public String authority() {
        return AUTHORITY_PREFIX + name();
    }

    public static Optional<SmartRoadRole> fromKeycloakRole(String roleName) {
        if (roleName == null || roleName.isBlank()) {
            return Optional.empty();
        }
        for (SmartRoadRole role : values()) {
            if (role.name().equals(roleName)) {
                return Optional.of(role);
            }
        }
        return Optional.empty();
    }

    public static Optional<SmartRoadRole> fromAuthority(String authority) {
        if (authority == null || !authority.startsWith(AUTHORITY_PREFIX)) {
            return Optional.empty();
        }
        return fromKeycloakRole(authority.substring(AUTHORITY_PREFIX.length()));
    }
}
