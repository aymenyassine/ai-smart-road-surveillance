package com.smartroad.service;

import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.Alerte;
import com.smartroad.domain.Camera;
import com.smartroad.domain.Detection;
import com.smartroad.dto.AlertSummaryResponse;
import com.smartroad.dto.DetectionIngestionRequest;
import com.smartroad.dto.DetectionIngestionResponse;
import com.smartroad.event.AlertCreatedEvent;
import com.smartroad.exception.CameraNotFoundException;
import com.smartroad.mapper.AlertMapper;
import com.smartroad.repository.AlerteRepository;
import com.smartroad.repository.CameraRepository;
import com.smartroad.repository.DetectionRepository;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

@Service
public class DetectionPersistenceService {

    private final CameraRepository cameraRepository;
    private final AlertEvaluationService alertEvaluationService;
    private final DetectionRepository detectionRepository;
    private final AlerteRepository alerteRepository;
    private final PlateNormalizer plateNormalizer;
    private final AlertMapper alertMapper;
    private final ApplicationEventPublisher eventPublisher;

    public DetectionPersistenceService(
            CameraRepository cameraRepository,
            AlertEvaluationService alertEvaluationService,
            DetectionRepository detectionRepository,
            AlerteRepository alerteRepository,
            PlateNormalizer plateNormalizer,
            AlertMapper alertMapper,
            ApplicationEventPublisher eventPublisher
    ) {
        this.cameraRepository = cameraRepository;
        this.alertEvaluationService = alertEvaluationService;
        this.detectionRepository = detectionRepository;
        this.alerteRepository = alerteRepository;
        this.plateNormalizer = plateNormalizer;
        this.alertMapper = alertMapper;
        this.eventPublisher = eventPublisher;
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
                request.imageS3Key(),
                normalizeOptionalText(request.marqueIa()),
                normalizeOptionalText(request.modeleIa()),
                request.confianceMarque()
        );
        Detection savedDetection = detectionRepository.saveAndFlush(detection);
        Alerte createdAlert = createAlertIfEvaluated(savedDetection);
        if (createdAlert != null) {
            eventPublisher.publishEvent(new AlertCreatedEvent(alertMapper.toListItem(createdAlert)));
        }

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

    private Alerte createAlertIfEvaluated(Detection savedDetection) {
        return alertEvaluationService.evaluate(savedDetection)
                .map(result -> alerteRepository.save(
                        new Alerte(savedDetection, result.signalement(), result.typeAlerte(), AlertStatus.NEW)
                ))
                .orElse(null);
    }

    private DetectionIngestionResponse toResponse(Detection detection, Alerte alerte, boolean duplicate) {
        String cameraId = detection.getCamera() != null ? detection.getCamera().getId() : null;
        return new DetectionIngestionResponse(
                detection.getId(),
                detection.getEventId(),
                cameraId,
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

    private static String normalizeOptionalText(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
