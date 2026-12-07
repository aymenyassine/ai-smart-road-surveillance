package com.smartroad.service;

import com.smartroad.config.SmartRoadMinioProperties;
import com.smartroad.domain.Detection;
import com.smartroad.domain.Signalement;
import com.smartroad.dto.PresignedUrlResponse;
import com.smartroad.exception.DetectionNotFoundException;
import com.smartroad.exception.MediaNotFoundException;
import com.smartroad.exception.SignalementNotFoundException;
import com.smartroad.repository.DetectionRepository;
import com.smartroad.repository.SignalementRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MediaService {

    private final DetectionRepository detectionRepository;
    private final SignalementRepository signalementRepository;
    private final MediaStoragePort mediaStoragePort;
    private final SmartRoadMinioProperties minioProperties;

    public MediaService(
            DetectionRepository detectionRepository,
            SignalementRepository signalementRepository,
            MediaStoragePort mediaStoragePort,
            SmartRoadMinioProperties minioProperties
    ) {
        this.detectionRepository = detectionRepository;
        this.signalementRepository = signalementRepository;
        this.mediaStoragePort = mediaStoragePort;
        this.minioProperties = minioProperties;
    }

    @Transactional(readOnly = true)
    public PresignedUrlResponse getDetectionCaptureUrl(Long detectionId) {
        if (detectionId == null) {
            throw new DetectionNotFoundException(null);
        }
        Detection detection = detectionRepository.findById(detectionId)
                .orElseThrow(() -> new DetectionNotFoundException(detectionId));
        String imageKey = detection.getImageS3Key();
        if (imageKey == null || imageKey.isBlank()) {
            throw new MediaNotFoundException("Aucun cliché associé à la détection : " + detectionId);
        }
        PresignedUrlResult result = mediaStoragePort.generatePresignedGetUrl(
                minioProperties.bucketCaptures(),
                imageKey
        );
        return toResponse(result);
    }

    @Transactional(readOnly = true)
    public PresignedUrlResponse getSignalementPhotoUrl(Long signalementId) {
        if (signalementId == null) {
            throw new SignalementNotFoundException(null);
        }
        Signalement signalement = signalementRepository.findById(signalementId)
                .orElseThrow(() -> new SignalementNotFoundException(signalementId));
        String photoKey = signalement.getPhotoRefKey();
        if (photoKey == null || photoKey.isBlank()) {
            throw new MediaNotFoundException("Aucune photo de référence associée au signalement : " + signalementId);
        }
        PresignedUrlResult result = mediaStoragePort.generatePresignedGetUrl(
                minioProperties.bucketReferences(),
                photoKey
        );
        return toResponse(result);
    }

    private static PresignedUrlResponse toResponse(PresignedUrlResult result) {
        return new PresignedUrlResponse(result.url(), result.expiresAt(), result.objectKey());
    }
}
