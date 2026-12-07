package com.smartroad.service;

import com.smartroad.config.SmartRoadOcrProperties;
import com.smartroad.domain.AlertType;
import com.smartroad.domain.Detection;
import com.smartroad.domain.Signalement;
import com.smartroad.domain.SignalementStatus;
import com.smartroad.repository.SignalementRepository;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Objects;
import java.util.Optional;

@Service
public class AlertEvaluationService {

    private final SignalementRepository signalementRepository;
    private final SmartRoadOcrProperties ocrProperties;
    private final List<AlertEvaluationRule> rules;

    public AlertEvaluationService(
            SignalementRepository signalementRepository,
            SmartRoadOcrProperties ocrProperties
    ) {
        this.signalementRepository = signalementRepository;
        this.ocrProperties = ocrProperties;
        this.rules = List.of(
                this::evaluateAttributeMismatch,
                this::evaluateVehicleMatch,
                this::evaluateLowConfidence
        );
    }

    public Optional<AlertEvaluationResult> evaluate(Detection detection) {
        Objects.requireNonNull(detection, "detection must not be null");
        Signalement activeSignalement = findActiveSignalement(detection.getMatriculeLu());

        for (AlertEvaluationRule rule : rules) {
            Optional<AlertEvaluationResult> result = rule.evaluate(detection, activeSignalement);
            if (result.isPresent()) {
                return result;
            }
        }
        return Optional.empty();
    }

    private Signalement findActiveSignalement(String plate) {
        if (plate == null || plate.isBlank()) {
            return null;
        }
        return signalementRepository
                .findFirstByMatriculeAndStatutOrderByCreatedAtDesc(plate, SignalementStatus.ACTIF)
                .orElse(null);
    }

    private Optional<AlertEvaluationResult> evaluateAttributeMismatch(
            Detection detection,
            Signalement activeSignalement
    ) {
        if (activeSignalement == null) {
            return Optional.empty();
        }
        boolean categorieMismatch = hasObservableMismatch(
                detection.getCategorieIa(),
                activeSignalement.getCategorie()
        );
        boolean couleurMismatch = hasObservableMismatch(
                detection.getCouleurIa(),
                activeSignalement.getCouleur()
        );
        boolean marqueMismatch = hasObservableMismatch(
                detection.getMarqueIa(),
                activeSignalement.getMarque()
        );
        boolean modeleMismatch = hasObservableMismatch(
                detection.getModeleIa(),
                activeSignalement.getModele()
        );
        if (categorieMismatch || couleurMismatch || marqueMismatch || modeleMismatch) {
            return Optional.of(new AlertEvaluationResult(AlertType.ATTRIBUTE_MISMATCH, activeSignalement));
        }
        return Optional.empty();
    }

    private Optional<AlertEvaluationResult> evaluateVehicleMatch(
            Detection detection,
            Signalement activeSignalement
    ) {
        if (activeSignalement == null) {
            return Optional.empty();
        }
        return Optional.of(new AlertEvaluationResult(AlertType.VEHICLE_MATCH, activeSignalement));
    }

    private Optional<AlertEvaluationResult> evaluateLowConfidence(
            Detection detection,
            Signalement activeSignalement
    ) {
        Double confianceOcr = detection.getConfianceOcr();
        if (confianceOcr != null && confianceOcr < ocrProperties.confidenceThreshold()) {
            return Optional.of(new AlertEvaluationResult(AlertType.LOW_CONFIDENCE, null));
        }
        return Optional.empty();
    }

    private static boolean hasObservableMismatch(String detectedValue, String reportedValue) {
        if (detectedValue == null || detectedValue.isBlank()) {
            return false;
        }
        if (reportedValue == null || reportedValue.isBlank()) {
            return false;
        }
        return !detectedValue.trim().equalsIgnoreCase(reportedValue.trim());
    }
}
