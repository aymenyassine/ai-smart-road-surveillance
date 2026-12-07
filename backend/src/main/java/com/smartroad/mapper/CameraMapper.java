package com.smartroad.mapper;

import com.smartroad.domain.Camera;
import com.smartroad.dto.CameraResponse;
import org.springframework.stereotype.Component;

import java.util.Objects;

@Component
public class CameraMapper {

    public CameraResponse toResponse(Camera camera) {
        Objects.requireNonNull(camera, "camera must not be null");
        return new CameraResponse(
                camera.getId(),
                camera.getNom(),
                camera.getLatitude(),
                camera.getLongitude(),
                camera.getHauteur(),
                camera.getYaw(),
                camera.getPitch(),
                camera.getFov(),
                camera.getActive(),
                camera.getCreatedAt()
        );
    }
}
