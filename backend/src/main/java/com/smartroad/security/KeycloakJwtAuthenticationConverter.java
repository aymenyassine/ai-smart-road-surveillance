package com.smartroad.security;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

public class KeycloakJwtAuthenticationConverter implements Converter<Jwt, AbstractAuthenticationToken> {

    private final ObjectMapper objectMapper;

    public KeycloakJwtAuthenticationConverter(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Override
    public AbstractAuthenticationToken convert(Jwt jwt) {
        Set<SmartRoadRole> roles = extractWhitelistedRoles(jwt);
        List<GrantedAuthority> authorities = roles.stream()
                .map(role -> (GrantedAuthority) new SimpleGrantedAuthority(role.authority()))
                .toList();

        String principalName = jwt.getClaimAsString("preferred_username");
        if (principalName == null || principalName.isBlank()) {
            principalName = jwt.getSubject();
        }
        return new JwtAuthenticationToken(jwt, authorities, principalName);
    }

    private Set<SmartRoadRole> extractWhitelistedRoles(Jwt jwt) {
        Set<SmartRoadRole> matched = EnumSet.noneOf(SmartRoadRole.class);
        Object realmAccessClaim = jwt.getClaim("realm_access");
        if (realmAccessClaim == null) {
            return matched;
        }
        try {
            RealmAccessClaim realmAccess = objectMapper.convertValue(realmAccessClaim, RealmAccessClaim.class);
            if (realmAccess != null && realmAccess.roles() != null) {
                for (String roleName : realmAccess.roles()) {
                    Optional<SmartRoadRole> role = SmartRoadRole.fromKeycloakRole(roleName);
                    role.ifPresent(matched::add);
                }
            }
        } catch (IllegalArgumentException ignored) {
            // Claim realm_access malformé : aucun rôle accordé
        }
        return matched;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record RealmAccessClaim(List<String> roles) {
    }
}
