package com.smartroad.service;

import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;
import com.smartroad.domain.SignalementStatus;
import com.smartroad.dto.DashboardStatsResponse;
import com.smartroad.repository.AlerteRepository;
import com.smartroad.repository.DetectionRepository;
import com.smartroad.repository.SignalementRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class StatsServiceTest {

    @Mock
    private DetectionRepository detectionRepository;

    @Mock
    private AlerteRepository alerteRepository;

    @Mock
    private SignalementRepository signalementRepository;

    private StatsService statsService;

    @BeforeEach
    void setUp() {
        statsService = new StatsService(detectionRepository, alerteRepository, signalementRepository);
    }

    @Test
    void getOverviewAggregatesAllCountersAccurately() {
        when(detectionRepository.count()).thenReturn(1420L);
        when(alerteRepository.count()).thenReturn(35L);
        when(signalementRepository.count()).thenReturn(18L);
        when(signalementRepository.countByStatut(SignalementStatus.ACTIF)).thenReturn(11L);
        when(signalementRepository.countByStatut(SignalementStatus.CLOS)).thenReturn(7L);

        when(alerteRepository.countByStatut(AlertStatus.NEW)).thenReturn(9L);
        when(alerteRepository.countByStatut(AlertStatus.UNDER_REVIEW)).thenReturn(6L);
        when(alerteRepository.countByStatut(AlertStatus.CONFIRMED)).thenReturn(14L);
        when(alerteRepository.countByStatut(AlertStatus.DISMISSED)).thenReturn(6L);

        when(alerteRepository.countByTypeAlerte(AlertType.VEHICLE_MATCH)).thenReturn(20L);
        when(alerteRepository.countByTypeAlerte(AlertType.ATTRIBUTE_MISMATCH)).thenReturn(10L);
        when(alerteRepository.countByTypeAlerte(AlertType.LOW_CONFIDENCE)).thenReturn(5L);

        Instant before = Instant.now();
        DashboardStatsResponse response = statsService.getOverview();
        Instant after = Instant.now();

        assertThat(response.totalDetections()).isEqualTo(1420L);
        assertThat(response.totalAlertes()).isEqualTo(35L);
        assertThat(response.totalSignalements()).isEqualTo(18L);
        assertThat(response.activeSignalements()).isEqualTo(11L);
        assertThat(response.closedSignalements()).isEqualTo(7L);

        assertThat(response.alertesByStatus().newAlerts()).isEqualTo(9L);
        assertThat(response.alertesByStatus().underReview()).isEqualTo(6L);
        assertThat(response.alertesByStatus().confirmed()).isEqualTo(14L);
        assertThat(response.alertesByStatus().dismissed()).isEqualTo(6L);

        assertThat(response.alertesByType().vehicleMatch()).isEqualTo(20L);
        assertThat(response.alertesByType().attributeMismatch()).isEqualTo(10L);
        assertThat(response.alertesByType().lowConfidence()).isEqualTo(5L);

        assertThat(response.generatedAt()).isNotNull();
        assertThat(response.generatedAt()).isBetween(before, after);

        verify(detectionRepository).count();
        verify(alerteRepository).count();
        verify(signalementRepository).count();
        verify(signalementRepository).countByStatut(SignalementStatus.ACTIF);
        verify(signalementRepository).countByStatut(SignalementStatus.CLOS);
        verify(alerteRepository).countByStatut(AlertStatus.NEW);
        verify(alerteRepository).countByStatut(AlertStatus.UNDER_REVIEW);
        verify(alerteRepository).countByStatut(AlertStatus.CONFIRMED);
        verify(alerteRepository).countByStatut(AlertStatus.DISMISSED);
        verify(alerteRepository).countByTypeAlerte(AlertType.VEHICLE_MATCH);
        verify(alerteRepository).countByTypeAlerte(AlertType.ATTRIBUTE_MISMATCH);
        verify(alerteRepository).countByTypeAlerte(AlertType.LOW_CONFIDENCE);
    }
}
