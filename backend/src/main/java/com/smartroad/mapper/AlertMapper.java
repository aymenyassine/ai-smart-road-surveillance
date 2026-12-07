package com.smartroad.mapper;

import com.smartroad.domain.Alerte;
import com.smartroad.domain.Camera;
import com.smartroad.domain.Detection;
import com.smartroad.domain.Signalement;
import com.smartroad.dto.AlertDetailResponse;
import com.smartroad.dto.AlertListItemResponse;
import com.smartroad.dto.DetectionSummaryResponse;
import com.smartroad.dto.SignalementSummaryResponse;
import org.springframework.stereotype.Component;

@Component
public class AlertMapper {

    public AlertListItemResponse toListItem(Alerte alerte) {
        Detection detection = alerte.getDetection();
        Camera camera = detection != null ? detection.getCamera() : null;
        Signalement signalement = alerte.getSignalement();

        return new AlertListItemResponse(
                alerte.getId(),
                alerte.getTypeAlerte(),
                alerte.getStatut(),
                alerte.getCreatedAt(),
                detection != null ? detection.getId() : null,
                detection != null ? detection.getMatriculeLu() : null,
                camera != null ? camera.getId() : null,
                camera != null ? camera.getNom() : null,
                detection != null ? detection.getConfianceOcr() : null,
                signalement != null ? signalement.getId() : null,
                alerte.getDecidedBy(),
                alerte.getDecidedAt()
        );
    }

    public AlertDetailResponse toDetail(Alerte alerte) {
        return new AlertDetailResponse(
                alerte.getId(),
                alerte.getTypeAlerte(),
                alerte.getStatut(),
                alerte.getDecisionMotif(),
                alerte.getDecidedBy(),
                alerte.getDecidedAt(),
                alerte.getCreatedAt(),
                toDetectionSummary(alerte.getDetection()),
                toSignalementSummary(alerte.getSignalement())
        );
    }

    private DetectionSummaryResponse toDetectionSummary(Detection detection) {
        if (detection == null) {
            return null;
        }
        Camera camera = detection.getCamera();
        return new DetectionSummaryResponse(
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
                detection.getMarqueIa(),
                detection.getModeleIa(),
                detection.getConfianceMarque()
        );
    }

    private SignalementSummaryResponse toSignalementSummary(Signalement signalement) {
        if (signalement == null) {
            return null;
        }
        return new SignalementSummaryResponse(
                signalement.getId(),
                signalement.getMatricule(),
                signalement.getMarque(),
                signalement.getModele(),
                signalement.getCouleur(),
                signalement.getCategorie(),
                signalement.getMotif(),
                signalement.getStatut(),
                signalement.getPhotoRefKey()
        );
    }
}
