package com.smartroad.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

@ConfigurationProperties(prefix = "smartroad.security")
public record SmartRoadSecurityProperties(
        String issuerUri,
        String jwkSetUri,
        String expectedAudience,
        List<String> allowedOrigins
) {
}
