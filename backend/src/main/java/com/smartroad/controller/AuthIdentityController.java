package com.smartroad.controller;

import com.smartroad.security.SmartRoadRole;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Comparator;
import java.util.List;
import java.util.Optional;

@RestController
@RequestMapping("/api/v1")
public class AuthIdentityController {

    @GetMapping("/me")
    public UserIdentityResponse me(Authentication authentication) {
        List<SmartRoadRole> roles = extractRoles(authentication);

        if (authentication instanceof JwtAuthenticationToken jwtAuth) {
            Jwt jwt = jwtAuth.getToken();
            return new UserIdentityResponse(
                    authentication.getName(),
                    jwt.getSubject(),
                    jwt.getClaimAsString("email"),
                    roles,
                    jwt.getIssuer() != null ? jwt.getIssuer().toString() : null,
                    jwt.getAudience(),
                    jwt.getClaimAsString("azp")
            );
        }

        return new UserIdentityResponse(
                authentication.getName(),
                null,
                null,
                roles,
                null,
                List.of(),
                null
        );
    }

    @GetMapping("/internal/status")
    public InternalStatusResponse internalStatus(Authentication authentication) {
        return new InternalStatusResponse(
                "AUTHORIZED",
                authentication.getName(),
                extractRoles(authentication)
        );
    }

    private List<SmartRoadRole> extractRoles(Authentication authentication) {
        return authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .map(SmartRoadRole::fromAuthority)
                .flatMap(Optional::stream)
                .sorted(Comparator.comparing(Enum::name))
                .toList();
    }

    public record UserIdentityResponse(
            String username,
            String sub,
            String email,
            List<SmartRoadRole> roles,
            String issuer,
            List<String> audience,
            String clientId
    ) {
    }

    public record InternalStatusResponse(
            String status,
            String principal,
            List<SmartRoadRole> roles
    ) {
    }
}
