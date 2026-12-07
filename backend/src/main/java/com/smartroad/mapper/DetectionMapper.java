package com.smartroad.mapper;

import com.smartroad.domain.Camera;
import com.smartroad.domain.Detection;
import com.smartroad.dto.DetectionHistoryItemResponse;
import org.springframework.stereotype.Component;

import java.util.Objects;

@Component
public class DetectionMapper {

    public DetectionHistoryItemResponse toHistoryItem(Detection detection) {
        Objects.requireNonNull(detection, "La détection est obligatoire");
        Camera camera = detection.getCamera();
        return new DetectionHistoryItemResponse(
                detection.getId(),
                detection.getEventId(),
                camera != null ? camera.getId() : null,
                camera != null ? camera.getNom() : null,
                detection.getCapturedAt(),
                detection.getMatriculeLu(),
                detection.getCategorieIa(),
                detection.getCouleurIa(),
                detection.getConfianceYolo(),
                detection.getConfianceOcr(),
                detection.getImageS3Key(),
                detection.getCreatedAt(),
                detection.getMarqueIa(),
                detection.getModeleIa(),
                detection.getConfianceMarque()
        );
    }
}
