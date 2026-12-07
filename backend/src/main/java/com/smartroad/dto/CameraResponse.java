package com.smartroad.dto;

import java.time.Instant;

public record CameraResponse(
        String id,
        String nom,
        Double latitude,
        Double longitude,
        Double hauteur,
        Double yaw,
        Double pitch,
        Double fov,
        Boolean active,
        Instant createdAt
) {
}
