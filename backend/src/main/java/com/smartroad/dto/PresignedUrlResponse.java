package com.smartroad.dto;

import java.time.Instant;

public record PresignedUrlResponse(
        String url,
        Instant expiresAt,
        String objectKey
) {
}
