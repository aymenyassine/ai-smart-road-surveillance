package com.smartroad.service;

import com.smartroad.config.SmartRoadMinioProperties;
import com.smartroad.domain.Detection;
import com.smartroad.domain.Signalement;
import com.smartroad.dto.PresignedUrlResponse;
import com.smartroad.dto.UploadedMediaResponse;
import com.smartroad.exception.DetectionNotFoundException;
import com.smartroad.exception.MediaNotFoundException;
import com.smartroad.exception.MediaStorageUnavailableException;
import com.smartroad.exception.SignalementNotFoundException;
import com.smartroad.repository.DetectionRepository;
import com.smartroad.repository.SignalementRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.util.Map;
import java.util.UUID;

@Service
public class MediaService {

    private static final long MAX_PHOTO_SIZE_BYTES = 5L * 1024L * 1024L;
    private static final Map<String, String> ALLOWED_IMAGE_TYPES = Map.of(
            "image/jpeg", ".jpg",
            "image/png", ".png",
            "image/webp", ".webp"
    );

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

    public UploadedMediaResponse uploadSignalementPhoto(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Le fichier image est obligatoire");
        }
        if (file.getSize() > MAX_PHOTO_SIZE_BYTES) {
            throw new IllegalArgumentException("L'image dépasse la taille maximale autorisée (5 Mo)");
        }
        String contentType = file.getContentType();
        String extension = contentType != null ? ALLOWED_IMAGE_TYPES.get(contentType.toLowerCase()) : null;
        if (extension == null) {
            throw new IllegalArgumentException("Format d'image non supporté (JPEG, PNG ou WEBP uniquement)");
        }
        String objectKey = "references/" + UUID.randomUUID() + extension;
        try (InputStream inputStream = file.getInputStream()) {
            String storedKey = mediaStoragePort.uploadObject(
                    minioProperties.bucketReferences(),
                    objectKey,
                    inputStream,
                    file.getSize(),
                    contentType
            );
            return new UploadedMediaResponse(storedKey, contentType, file.getSize());
        } catch (IOException ex) {
            throw new MediaStorageUnavailableException("Impossible de lire le fichier image", ex);
        }
    }

    private static PresignedUrlResponse toResponse(PresignedUrlResult result) {
        return new PresignedUrlResponse(result.url(), result.expiresAt(), result.objectKey());
    }
}
