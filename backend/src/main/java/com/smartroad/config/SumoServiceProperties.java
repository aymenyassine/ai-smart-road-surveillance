package com.smartroad.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import java.net.URI;

@ConfigurationProperties(prefix = "smartroad.sumo")
public record SumoServiceProperties(String baseUrl, String serviceToken) {
    public SumoServiceProperties {
        baseUrl = baseUrl == null || baseUrl.isBlank() ? "http://127.0.0.1:8090" : baseUrl.trim();
        serviceToken = serviceToken == null ? "" : serviceToken;
        URI uri;
        try {
            uri = URI.create(baseUrl);
        } catch (IllegalArgumentException exception) {
            throw new IllegalStateException("SUMO_SERVICE_URL must be a valid absolute URL", exception);
        }
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (!uri.isAbsolute() || host == null || uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null
                || !("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))) {
            throw new IllegalStateException("SUMO_SERVICE_URL must be an absolute HTTP(S) URL without credentials or fragments");
        }
        String normalizedHost = host.replace("[", "").replace("]", "");
        boolean loopback = normalizedHost.equalsIgnoreCase("localhost")
                || normalizedHost.equals("127.0.0.1") || normalizedHost.equals("::1");
        if ("http".equalsIgnoreCase(scheme) && !loopback) {
            throw new IllegalStateException("SUMO_SERVICE_URL must use HTTPS for non-loopback hosts");
        }
        String normalizedToken = serviceToken.trim();
        if (normalizedToken.length() < 32 || normalizedToken.regionMatches(true, 0, "CHANGE_ME", 0, 9)) {
            throw new IllegalStateException("SUMO_SERVICE_TOKEN must be a non-placeholder secret of at least 32 characters");
        }
        serviceToken = normalizedToken;
    }

    @Override
    public String toString() {
        return "SumoServiceProperties[baseUrl=" + baseUrl + ", serviceToken=<redacted>]";
    }
}
