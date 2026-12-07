package com.smartroad.service;

import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;
import com.smartroad.domain.SignalementStatus;
import com.smartroad.dto.AlertStatsByStatus;
import com.smartroad.dto.AlertStatsByType;
import com.smartroad.dto.DashboardStatsResponse;
import com.smartroad.repository.AlerteRepository;
import com.smartroad.repository.DetectionRepository;
import com.smartroad.repository.SignalementRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
public class StatsService {

    private final DetectionRepository detectionRepository;
    private final AlerteRepository alerteRepository;
    private final SignalementRepository signalementRepository;

    public StatsService(
            DetectionRepository detectionRepository,
            AlerteRepository alerteRepository,
            SignalementRepository signalementRepository
    ) {
        this.detectionRepository = detectionRepository;
        this.alerteRepository = alerteRepository;
        this.signalementRepository = signalementRepository;
    }

    @Transactional(readOnly = true)
    public DashboardStatsResponse getOverview() {
        long totalDetections = detectionRepository.count();
        long totalAlertes = alerteRepository.count();
        long totalSignalements = signalementRepository.count();
        long activeSignalements = signalementRepository.countByStatut(SignalementStatus.ACTIF);
        long closedSignalements = signalementRepository.countByStatut(SignalementStatus.CLOS);
        return new DashboardStatsResponse(
                totalDetections,
                totalAlertes,
                totalSignalements,
                activeSignalements,
                closedSignalements,
                buildAlertStatsByStatus(),
                buildAlertStatsByType(),
                Instant.now()
        );
    }

    private AlertStatsByStatus buildAlertStatsByStatus() {
        return new AlertStatsByStatus(
                alerteRepository.countByStatut(AlertStatus.NEW),
                alerteRepository.countByStatut(AlertStatus.UNDER_REVIEW),
                alerteRepository.countByStatut(AlertStatus.CONFIRMED),
                alerteRepository.countByStatut(AlertStatus.DISMISSED)
        );
    }

    private AlertStatsByType buildAlertStatsByType() {
        return new AlertStatsByType(
                alerteRepository.countByTypeAlerte(AlertType.VEHICLE_MATCH),
                alerteRepository.countByTypeAlerte(AlertType.ATTRIBUTE_MISMATCH),
                alerteRepository.countByTypeAlerte(AlertType.LOW_CONFIDENCE)
        );
    }
}
