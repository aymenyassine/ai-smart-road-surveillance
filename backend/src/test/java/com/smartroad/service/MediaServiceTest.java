package com.smartroad.service;

import com.smartroad.config.SmartRoadMinioProperties;
import com.smartroad.domain.Camera;
import com.smartroad.domain.Detection;
import com.smartroad.domain.Signalement;
import com.smartroad.dto.PresignedUrlResponse;
import com.smartroad.exception.DetectionNotFoundException;
import com.smartroad.exception.MediaNotFoundException;
import com.smartroad.exception.SignalementNotFoundException;
import com.smartroad.repository.DetectionRepository;
import com.smartroad.repository.SignalementRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MediaServiceTest {

    private static final Instant CAPTURED_AT = Instant.parse("2026-04-20T10:15:30Z");
    private static final Instant EXPIRES_AT = Instant.parse("2026-04-20T10:20:30Z");
    private static final String BUCKET_CAPTURES = "captures";
    private static final String BUCKET_REFERENCES = "references";

    @Mock
    private DetectionRepository detectionRepository;

    @Mock
    private SignalementRepository signalementRepository;

    @Mock
    private MediaStoragePort mediaStoragePort;

    private MediaService mediaService;

    @BeforeEach
    void setUp() {
        SmartRoadMinioProperties properties = new SmartRoadMinioProperties(
                "http://localhost:9000",
                "minioadmin",
                "miniosecret",
                BUCKET_CAPTURES,
                BUCKET_REFERENCES,
                300
        );
        mediaService = new MediaService(
                detectionRepository,
                signalementRepository,
                mediaStoragePort,
                properties
        );
    }

    @Test
    void getDetectionCaptureUrlWhenDetectionAndKeyExistReturnsPresignedUrl() {
        String key = "detections/2026/04/20/evt-001.jpg";
        Detection detection = buildDetection(101L, key);
        when(detectionRepository.findById(101L)).thenReturn(Optional.of(detection));
        when(mediaStoragePort.generatePresignedGetUrl(BUCKET_CAPTURES, key))
                .thenReturn(new PresignedUrlResult("https://minio.local/captures/" + key + "?sig=abc", EXPIRES_AT, key));

        PresignedUrlResponse response = mediaService.getDetectionCaptureUrl(101L);

        assertThat(response.url()).isEqualTo("https://minio.local/captures/" + key + "?sig=abc");
        assertThat(response.expiresAt()).isEqualTo(EXPIRES_AT);
        assertThat(response.objectKey()).isEqualTo(key);
        verify(mediaStoragePort).generatePresignedGetUrl(BUCKET_CAPTURES, key);
    }

    @Test
    void getDetectionCaptureUrlWhenDetectionNotFoundThrowsDetectionNotFoundException() {
        when(detectionRepository.findById(999L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> mediaService.getDetectionCaptureUrl(999L))
                .isInstanceOf(DetectionNotFoundException.class)
                .hasMessageContaining("999");

        verifyNoInteractions(mediaStoragePort);
    }

    @Test
    void getDetectionCaptureUrlWhenImageKeyMissingThrowsMediaNotFoundException() {
        Detection detection = buildDetection(102L, "   ");
        when(detectionRepository.findById(102L)).thenReturn(Optional.of(detection));

        assertThatThrownBy(() -> mediaService.getDetectionCaptureUrl(102L))
                .isInstanceOf(MediaNotFoundException.class)
                .hasMessageContaining("102");

        verifyNoInteractions(mediaStoragePort);
    }

    @Test
    void getSignalementPhotoUrlWhenSignalementAndPhotoKeyExistReturnsPresignedUrl() {
        String key = "signalements/42/ref.jpg";
        Signalement signalement = buildSignalement(42L, key);
        when(signalementRepository.findById(42L)).thenReturn(Optional.of(signalement));
        when(mediaStoragePort.generatePresignedGetUrl(BUCKET_REFERENCES, key))
                .thenReturn(new PresignedUrlResult("https://minio.local/references/" + key + "?sig=xyz", EXPIRES_AT, key));

        PresignedUrlResponse response = mediaService.getSignalementPhotoUrl(42L);

        assertThat(response.url()).isEqualTo("https://minio.local/references/" + key + "?sig=xyz");
        assertThat(response.expiresAt()).isEqualTo(EXPIRES_AT);
        assertThat(response.objectKey()).isEqualTo(key);
        verify(mediaStoragePort).generatePresignedGetUrl(BUCKET_REFERENCES, key);
    }

    @Test
    void getSignalementPhotoUrlWhenSignalementNotFoundThrowsSignalementNotFoundException() {
        when(signalementRepository.findById(888L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> mediaService.getSignalementPhotoUrl(888L))
                .isInstanceOf(SignalementNotFoundException.class)
                .hasMessageContaining("888");

        verifyNoInteractions(mediaStoragePort);
    }

    @Test
    void getSignalementPhotoUrlWhenPhotoRefKeyIsNullThrowsMediaNotFoundException() {
        Signalement signalement = buildSignalement(43L, null);
        when(signalementRepository.findById(43L)).thenReturn(Optional.of(signalement));

        assertThatThrownBy(() -> mediaService.getSignalementPhotoUrl(43L))
                .isInstanceOf(MediaNotFoundException.class)
                .hasMessageContaining("43");

        verifyNoInteractions(mediaStoragePort);
    }

    private Detection buildDetection(Long id, String imageS3Key) {
        Camera camera = new Camera("cam-casa-01", "Casablanca Nord", 33.5731, -7.5898);
        Detection detection = new Detection(
                "evt-" + id,
                camera,
                CAPTURED_AT,
                "48021|ب|6",
                "car",
                "white",
                0.94,
                0.89,
                imageS3Key
        );
        ReflectionTestUtils.setField(detection, "id", id);
        return detection;
    }

    private Signalement buildSignalement(Long id, String photoRefKey) {
        Signalement signalement = new Signalement(
                "48021|ب|6",
                "Dacia",
                "Logan",
                "BLANC",
                "VOITURE",
                "Véhicule recherché",
                photoRefKey,
                10L
        );
        ReflectionTestUtils.setField(signalement, "id", id);
        return signalement;
    }
}
