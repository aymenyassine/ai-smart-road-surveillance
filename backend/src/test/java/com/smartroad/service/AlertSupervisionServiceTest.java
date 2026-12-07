package com.smartroad.service;

import com.smartroad.domain.AlertDecision;
import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;
import com.smartroad.domain.Alerte;
import com.smartroad.domain.AuditAction;
import com.smartroad.domain.AuditLog;
import com.smartroad.domain.Camera;
import com.smartroad.domain.Detection;
import com.smartroad.domain.Signalement;
import com.smartroad.domain.SignalementStatus;
import com.smartroad.domain.Utilisateur;
import com.smartroad.dto.AlertDecisionRequest;
import com.smartroad.dto.AlertDetailResponse;
import com.smartroad.dto.AlertListItemResponse;
import com.smartroad.dto.PageResponse;
import com.smartroad.exception.AlertNotFoundException;
import com.smartroad.mapper.AlertMapper;
import com.smartroad.repository.AlerteRepository;
import com.smartroad.repository.AuditLogRepository;
import com.smartroad.security.SmartRoadRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.Authentication;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AlertSupervisionServiceTest {

    private static final Instant CAPTURED_AT = Instant.parse("2026-04-20T10:15:30Z");
    private static final Instant ALERT_CREATED_AT = Instant.parse("2026-04-20T10:15:31Z");

    @Mock
    private AlerteRepository alerteRepository;

    @Mock
    private CurrentUserService currentUserService;

    @Mock
    private AuditLogRepository auditLogRepository;

    private AlertSupervisionService supervisionService;

    @BeforeEach
    void setUp() {
        AuditLogService auditLogService = new AuditLogService(auditLogRepository);
        supervisionService = new AlertSupervisionService(
                alerteRepository,
                new AlertMapper(),
                currentUserService,
                auditLogService
        );
    }

    @Test
    void listAlertsClampsPageAndSizeAndReturnsPageResponse() {
        Alerte alerte = buildAlerte(501L, AlertStatus.NEW);
        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);

        when(alerteRepository.findAllFiltered(eq(AlertStatus.NEW), eq(AlertType.VEHICLE_MATCH), pageableCaptor.capture()))
                .thenAnswer(invocation -> {
                    Pageable captured = invocation.getArgument(2);
                    return new PageImpl<>(List.of(alerte), captured, 1);
                });

        PageResponse<AlertListItemResponse> response = supervisionService.listAlerts(
                AlertStatus.NEW,
                AlertType.VEHICLE_MATCH,
                -3,
                500
        );

        Pageable usedPageable = pageableCaptor.getValue();
        assertThat(usedPageable.getPageNumber()).isEqualTo(0);
        assertThat(usedPageable.getPageSize()).isEqualTo(100);
        assertThat(usedPageable.getSort()).isEqualTo(Sort.by(Sort.Direction.DESC, "createdAt"));

        assertThat(response.page()).isEqualTo(0);
        assertThat(response.size()).isEqualTo(100);
        assertThat(response.totalElements()).isEqualTo(1);
        assertThat(response.totalPages()).isEqualTo(1);
        assertThat(response.first()).isTrue();
        assertThat(response.last()).isTrue();
        assertThat(response.content()).hasSize(1);
        assertThat(response.content().get(0).id()).isEqualTo(501L);
        assertThat(response.content().get(0).matriculeLu()).isEqualTo("48021|ب|6");
        assertThat(response.content().get(0).cameraId()).isEqualTo("cam-casa-01");
    }

    @Test
    void listAlertsClampsSizeBelowMinimumToOne() {
        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);

        when(alerteRepository.findAllFiltered(eq(null), eq(null), pageableCaptor.capture()))
                .thenAnswer(invocation -> Page.empty(invocation.getArgument(2)));

        PageResponse<AlertListItemResponse> response = supervisionService.listAlerts(null, null, 0, 0);

        assertThat(pageableCaptor.getValue().getPageSize()).isEqualTo(1);
        assertThat(response.size()).isEqualTo(1);
        assertThat(response.content()).isEmpty();
    }

    @Test
    void getAlertDetailReturnsMappedDetailResponse() {
        Alerte alerte = buildAlerte(501L, AlertStatus.NEW);
        when(alerteRepository.findDetailedById(501L)).thenReturn(Optional.of(alerte));

        AlertDetailResponse detail = supervisionService.getAlertDetail(501L);

        assertThat(detail.id()).isEqualTo(501L);
        assertThat(detail.typeAlerte()).isEqualTo(AlertType.VEHICLE_MATCH);
        assertThat(detail.statut()).isEqualTo(AlertStatus.NEW);
        assertThat(detail.detection()).isNotNull();
        assertThat(detail.detection().matriculeLu()).isEqualTo("48021|ب|6");
        assertThat(detail.detection().marqueIa()).isEqualTo("Dacia");
        assertThat(detail.detection().modeleIa()).isEqualTo("Logan");
        assertThat(detail.detection().confianceMarque()).isEqualTo(0.88);
        assertThat(detail.signalement()).isNotNull();
        assertThat(detail.signalement().id()).isEqualTo(42L);
    }

    @Test
    void getAlertDetailThrowsAlertNotFoundExceptionWhenMissing() {
        when(alerteRepository.findDetailedById(999L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> supervisionService.getAlertDetail(999L))
                .isInstanceOf(AlertNotFoundException.class)
                .hasMessageContaining("999");
    }

    @Test
    void startReviewTransitionsToUnderReviewAndRecordsAuditLog() {
        Alerte alerte = buildAlerte(501L, AlertStatus.NEW);
        Utilisateur operator = buildUser(15L, "operator1", SmartRoadRole.OPERATOR);
        Authentication authentication = mock(Authentication.class);

        when(alerteRepository.findDetailedById(501L)).thenReturn(Optional.of(alerte));
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(operator);
        when(auditLogRepository.save(any(AuditLog.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(alerteRepository.save(any(Alerte.class))).thenAnswer(invocation -> invocation.getArgument(0));

        AlertDetailResponse response = supervisionService.startReview(501L, authentication);

        assertThat(response.statut()).isEqualTo(AlertStatus.UNDER_REVIEW);

        ArgumentCaptor<AuditLog> auditCaptor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(auditCaptor.capture());
        AuditLog recorded = auditCaptor.getValue();
        assertThat(recorded.getUserId()).isEqualTo(15L);
        assertThat(recorded.getAction()).isEqualTo(AuditAction.ALERT_REVIEW_STARTED);
        assertThat(recorded.getCible()).isEqualTo("ALERTE:501");
        assertThat(recorded.getDetails()).isNotBlank();
    }

    @Test
    void decideConfirmedUpdatesAlerteAndRecordsConfirmedAuditLog() {
        Alerte alerte = buildAlerte(502L, AlertStatus.UNDER_REVIEW);
        Utilisateur operator = buildUser(15L, "operator1", SmartRoadRole.OPERATOR);
        Authentication authentication = mock(Authentication.class);
        AlertDecisionRequest request = new AlertDecisionRequest(
                AlertDecision.CONFIRMED,
                "  Véhicule identifié sur la photo  "
        );

        when(alerteRepository.findDetailedById(502L)).thenReturn(Optional.of(alerte));
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(operator);
        when(auditLogRepository.save(any(AuditLog.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(alerteRepository.save(any(Alerte.class))).thenAnswer(invocation -> invocation.getArgument(0));

        AlertDetailResponse response = supervisionService.decide(502L, request, authentication);

        assertThat(response.statut()).isEqualTo(AlertStatus.CONFIRMED);
        assertThat(response.decidedBy()).isEqualTo(15L);
        assertThat(response.decidedAt()).isNotNull();
        assertThat(response.decisionMotif()).isEqualTo("Véhicule identifié sur la photo");

        ArgumentCaptor<AuditLog> auditCaptor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(auditCaptor.capture());
        AuditLog recorded = auditCaptor.getValue();
        assertThat(recorded.getUserId()).isEqualTo(15L);
        assertThat(recorded.getAction()).isEqualTo(AuditAction.ALERT_CONFIRMED);
        assertThat(recorded.getCible()).isEqualTo("ALERTE:502");
        assertThat(recorded.getDetails()).isEqualTo("Véhicule identifié sur la photo");
    }

    @Test
    void decideDismissedUpdatesAlerteAndRecordsDismissedAuditLog() {
        Alerte alerte = buildAlerte(503L, AlertStatus.NEW);
        Utilisateur admin = buildUser(20L, "admin1", SmartRoadRole.ADMIN);
        Authentication authentication = mock(Authentication.class);
        AlertDecisionRequest request = new AlertDecisionRequest(
                AlertDecision.DISMISSED,
                "Erreur de lecture OCR"
        );

        when(alerteRepository.findDetailedById(503L)).thenReturn(Optional.of(alerte));
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(admin);
        when(auditLogRepository.save(any(AuditLog.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(alerteRepository.save(any(Alerte.class))).thenAnswer(invocation -> invocation.getArgument(0));

        AlertDetailResponse response = supervisionService.decide(503L, request, authentication);

        assertThat(response.statut()).isEqualTo(AlertStatus.DISMISSED);
        assertThat(response.decidedBy()).isEqualTo(20L);
        assertThat(response.decidedAt()).isNotNull();
        assertThat(response.decisionMotif()).isEqualTo("Erreur de lecture OCR");

        ArgumentCaptor<AuditLog> auditCaptor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(auditCaptor.capture());
        AuditLog recorded = auditCaptor.getValue();
        assertThat(recorded.getUserId()).isEqualTo(20L);
        assertThat(recorded.getAction()).isEqualTo(AuditAction.ALERT_DISMISSED);
        assertThat(recorded.getCible()).isEqualTo("ALERTE:503");
        assertThat(recorded.getDetails()).isEqualTo("Erreur de lecture OCR");
    }

    @Test
    void startReviewOnMissingAlertDoesNotWriteAuditLog() {
        Authentication authentication = mock(Authentication.class);
        when(alerteRepository.findDetailedById(888L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> supervisionService.startReview(888L, authentication))
                .isInstanceOf(AlertNotFoundException.class);

        verifyNoInteractions(currentUserService, auditLogRepository);
    }

    private Alerte buildAlerte(Long id, AlertStatus status) {
        Camera camera = new Camera("cam-casa-01", "Casablanca Nord", 33.5731, -7.5898);
        Detection detection = new Detection(
                "evt-sup-" + id,
                camera,
                CAPTURED_AT,
                "48021|ب|6",
                "car",
                "white",
                0.94,
                0.89,
                "detections/2026/04/20/evt-sup-" + id + ".jpg",
                "Dacia",
                "Logan",
                0.88
        );
        ReflectionTestUtils.setField(detection, "id", 101L);

        Signalement signalement = new Signalement("48021|ب|6", "Véhicule volé", SignalementStatus.ACTIF);
        ReflectionTestUtils.setField(signalement, "id", 42L);
        ReflectionTestUtils.setField(signalement, "categorie", "car");
        ReflectionTestUtils.setField(signalement, "couleur", "white");

        Alerte alerte = new Alerte(detection, signalement, AlertType.VEHICLE_MATCH, status);
        ReflectionTestUtils.setField(alerte, "id", id);
        ReflectionTestUtils.setField(alerte, "createdAt", ALERT_CREATED_AT);
        return alerte;
    }

    private Utilisateur buildUser(Long id, String login, SmartRoadRole role) {
        Utilisateur user = new Utilisateur(login, "keycloak-managed", "Benali", "Sara", role);
        ReflectionTestUtils.setField(user, "id", id);
        return user;
    }
}
