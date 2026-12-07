package com.smartroad.service;

import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;
import com.smartroad.domain.Alerte;
import com.smartroad.domain.Camera;
import com.smartroad.domain.Detection;
import com.smartroad.domain.SignalementStatus;
import com.smartroad.dto.AlertSummaryResponse;
import com.smartroad.dto.DetectionIngestionRequest;
import com.smartroad.dto.DetectionIngestionResponse;
import com.smartroad.exception.CameraNotFoundException;
import com.smartroad.repository.AlerteRepository;
import com.smartroad.repository.CameraRepository;
import com.smartroad.repository.DetectionRepository;
import com.smartroad.repository.SignalementRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

@Service
public class DetectionPersistenceService {

    private final CameraRepository cameraRepository;
    private final SignalementRepository signalementRepository;
    private final DetectionRepository detectionRepository;
    private final AlerteRepository alerteRepository;
    private final PlateNormalizer plateNormalizer;

    public DetectionPersistenceService(
            CameraRepository cameraRepository,
            SignalementRepository signalementRepository,
            DetectionRepository detectionRepository,
            AlerteRepository alerteRepository,
            PlateNormalizer plateNormalizer
    ) {
        this.cameraRepository = cameraRepository;
        this.signalementRepository = signalementRepository;
        this.detectionRepository = detectionRepository;
        this.alerteRepository = alerteRepository;
        this.plateNormalizer = plateNormalizer;
    }

    @Transactional
    public DetectionIngestionResponse persistNewOrReturnExisting(DetectionIngestionRequest request) {
        Optional<Detection> existing = detectionRepository.findByEventId(request.eventId());
        if (existing.isPresent()) {
            Detection existingDetection = existing.get();
            Alerte existingAlert = alerteRepository.findFirstByDetectionId(existingDetection.getId()).orElse(null);
            return toResponse(existingDetection, existingAlert, true);
        }

        Camera camera = cameraRepository.findById(request.cameraId())
                .orElseThrow(() -> new CameraNotFoundException(request.cameraId()));

        String normalizedPlate = plateNormalizer.normalize(request.matriculeLu());
        Detection detection = new Detection(
                request.eventId(),
                camera,
                request.capturedAt(),
                normalizedPlate,
                request.categorieIa(),
                request.couleurIa(),
                request.confianceYolo(),
                request.confianceOcr(),
                request.imageS3Key()
        );
        Detection savedDetection = detectionRepository.saveAndFlush(detection);
        Alerte createdAlert = createMatchingAlertIfPresent(savedDetection, normalizedPlate);

        return toResponse(savedDetection, createdAlert, false);
    }

    @Transactional(readOnly = true)
    public Optional<DetectionIngestionResponse> findExistingByEventId(String eventId) {
        return detectionRepository.findByEventId(eventId)
                .map(existing -> toResponse(
                        existing,
                        alerteRepository.findFirstByDetectionId(existing.getId()).orElse(null),
                        true
                ));
    }

    private Alerte createMatchingAlertIfPresent(Detection savedDetection, String normalizedPlate) {
        if (normalizedPlate == null) {
            return null;
        }

        return signalementRepository
                .findFirstByMatriculeAndStatutOrderByCreatedAtDesc(normalizedPlate, SignalementStatus.ACTIF)
                .map(signalement -> alerteRepository.save(
                        new Alerte(savedDetection, signalement, AlertType.VEHICLE_MATCH, AlertStatus.NEW)
                ))
                .orElse(null);
    }

    private DetectionIngestionResponse toResponse(Detection detection, Alerte alerte, boolean duplicate) {
        return new DetectionIngestionResponse(
                detection.getId(),
                detection.getEventId(),
                detection.getCamera().getId(),
                detection.getCapturedAt(),
                detection.getMatriculeLu(),
                duplicate,
                toAlertSummary(alerte)
        );
    }

    private AlertSummaryResponse toAlertSummary(Alerte alerte) {
        if (alerte == null) {
            return null;
        }

        Long signalementId = alerte.getSignalement() != null ? alerte.getSignalement().getId() : null;
        return new AlertSummaryResponse(
                alerte.getId(),
                signalementId,
                alerte.getTypeAlerte(),
                alerte.getStatut(),
                alerte.getCreatedAt()
        );
    }
}
