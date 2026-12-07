package com.smartroad.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "smartroad.minio")
public record SmartRoadMinioProperties(
        String endpoint,
        String accessKey,
        String secretKey,
        String bucketCaptures,
        String bucketReferences,
        int presignedUrlExpirySeconds
) {

    public static final int DEFAULT_EXPIRY_SECONDS = 300;
    public static final int MAX_EXPIRY_SECONDS = 604_800;

    public SmartRoadMinioProperties {
        if (presignedUrlExpirySeconds < 0 || presignedUrlExpirySeconds > MAX_EXPIRY_SECONDS) {
            throw new IllegalArgumentException(
                    "smartroad.minio.presigned-url-expiry-seconds must be in [0, " + MAX_EXPIRY_SECONDS + "]"
            );
        }
        if (presignedUrlExpirySeconds == 0) {
            presignedUrlExpirySeconds = DEFAULT_EXPIRY_SECONDS;
        }
    }
}
