package com.smartroad.service;

import java.time.Instant;

public record PresignedUrlResult(
        String url,
        Instant expiresAt,
        String objectKey
) {
}
