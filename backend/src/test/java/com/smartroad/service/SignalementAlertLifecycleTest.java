package com.smartroad.service;

import com.smartroad.config.SmartRoadOcrProperties;
import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;
import com.smartroad.domain.Alerte;
import com.smartroad.domain.AuditLog;
import com.smartroad.domain.Camera;
import com.smartroad.domain.Detection;
import com.smartroad.domain.Signalement;
import com.smartroad.domain.SignalementStatus;
import com.smartroad.domain.Utilisateur;
import com.smartroad.dto.DetectionIngestionRequest;
import com.smartroad.dto.DetectionIngestionResponse;
import com.smartroad.dto.SignalementCreateRequest;
import com.smartroad.dto.SignalementResponse;
import com.smartroad.event.AlertCreatedEvent;
import com.smartroad.mapper.AlertMapper;
import com.smartroad.mapper.SignalementMapper;
import com.smartroad.repository.AlerteRepository;
import com.smartroad.repository.AuditLogRepository;
import com.smartroad.repository.CameraRepository;
import com.smartroad.repository.DetectionRepository;
import com.smartroad.repository.SignalementRepository;
import com.smartroad.security.SmartRoadRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.core.Authentication;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SignalementAlertLifecycleTest {

    private static final String CAMERA_ID = "cam-casa-01";
    private static final Instant FIRST_CAPTURED_AT = Instant.parse("2026-04-21T10:00:00Z");
    private static final Instant SECOND_CAPTURED_AT = Instant.parse("2026-04-21T10:15:00Z");

    @Mock
    private SignalementRepository signalementRepository;

    @Mock
    private CameraRepository cameraRepository;

    @Mock
    private DetectionRepository detectionRepository;

    @Mock
    private AlerteRepository alerteRepository;

    @Mock
    private CurrentUserService currentUserService;

    @Mock
    private AuditLogRepository auditLogRepository;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    private SignalementService signalementService;
    private DetectionPersistenceService detectionPersistenceService;

    private final Map<Long, Signalement> signalementStore = new LinkedHashMap<>();
    private final Map<String, Detection> detectionStore = new LinkedHashMap<>();
    private final AtomicLong signalementSeq = new AtomicLong(1L);
    private final AtomicLong detectionSeq = new AtomicLong(100L);
    private final AtomicLong alerteSeq = new AtomicLong(500L);

    @BeforeEach
    void setUp() {
        PlateNormalizer plateNormalizer = new PlateNormalizer();
        AuditLogService auditLogService = new AuditLogService(auditLogRepository);
        AlertEvaluationService alertEvaluationService = new AlertEvaluationService(
                signalementRepository,
                new SmartRoadOcrProperties(0.75)
        );

        signalementService = new SignalementService(
                signalementRepository,
                new SignalementMapper(),
                plateNormalizer,
                currentUserService,
                auditLogService
        );
        detectionPersistenceService = new DetectionPersistenceService(
                cameraRepository,
                alertEvaluationService,
                detectionRepository,
                alerteRepository,
                plateNormalizer,
                new AlertMapper(),
                eventPublisher
        );

        configureInMemoryRepositories();
    }

    @Test
    void activeSignalementTriggersVehicleMatchAlertAndClosedSignalementStopsTriggeringAlerts() {
        Authentication authentication = mock(Authentication.class);
        Utilisateur manager = new Utilisateur("manager1", "keycloak-managed", "Alami", "Nadia", SmartRoadRole.REPORT_MANAGER);
        ReflectionTestUtils.setField(manager, "id", 10L);
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(manager);

        // 1. Create active signalement with whitespace-padded plate and blank category
        SignalementCreateRequest createRequest = new SignalementCreateRequest(
                " 48021 | ب | 6 ",
                "Dacia",
                "Logan",
                "BLANC",
                "   ",
                "Véhicule signalé volé",
                null
        );
        SignalementResponse created = signalementService.create(createRequest, authentication);

        assertThat(created.id()).isNotNull();
        assertThat(created.matricule()).isEqualTo("48021|ب|6");
        assertThat(created.categorie()).isNull();
        assertThat(created.couleur()).isEqualTo("BLANC");
        assertThat(created.statut()).isEqualTo(SignalementStatus.ACTIF);
        assertThat(created.closedAt()).isNull();

        // 2. Ingest detection matching the active signalement -> VEHICLE_MATCH alert (NEW)
        DetectionIngestionRequest firstDetection = new DetectionIngestionRequest(
                "evt-lifecycle-001",
                CAMERA_ID,
                FIRST_CAPTURED_AT,
                "48021|ب|6",
                "VOITURE",
                "BLANC",
                0.95,
                0.91,
                "detections/2026/04/21/evt-lifecycle-001.jpg"
        );
        DetectionIngestionResponse firstResponse = detectionPersistenceService.persistNewOrReturnExisting(firstDetection);

        assertThat(firstResponse.duplicate()).isFalse();
        assertThat(firstResponse.matriculeLu()).isEqualTo("48021|ب|6");
        assertThat(firstResponse.alert()).isNotNull();
        assertThat(firstResponse.alert().signalementId()).isEqualTo(created.id());
        assertThat(firstResponse.alert().typeAlerte()).isEqualTo(AlertType.VEHICLE_MATCH);
        assertThat(firstResponse.alert().statut()).isEqualTo(AlertStatus.NEW);

        // 3. Close the signalement
        SignalementResponse closed = signalementService.close(created.id(), authentication);

        assertThat(closed.id()).isEqualTo(created.id());
        assertThat(closed.statut()).isEqualTo(SignalementStatus.CLOS);
        assertThat(closed.closedAt()).isNotNull();

        // 4. Ingest a new detection with the same plate -> no alert triggered
        DetectionIngestionRequest secondDetection = new DetectionIngestionRequest(
                "evt-lifecycle-002",
                CAMERA_ID,
                SECOND_CAPTURED_AT,
                "48021|ب|6",
                "VOITURE",
                "BLANC",
                0.95,
                0.91,
                "detections/2026/04/21/evt-lifecycle-002.jpg"
        );
        DetectionIngestionResponse secondResponse = detectionPersistenceService.persistNewOrReturnExisting(secondDetection);

        assertThat(secondResponse.duplicate()).isFalse();
        assertThat(secondResponse.matriculeLu()).isEqualTo("48021|ب|6");
        assertThat(secondResponse.alert()).isNull();

        verify(eventPublisher, times(1)).publishEvent(any(AlertCreatedEvent.class));
        verifyNoMoreInteractions(eventPublisher);
    }

    private void configureInMemoryRepositories() {
        Camera camera = new Camera(CAMERA_ID, "Casablanca Nord", 33.5731, -7.5898);
        when(cameraRepository.findById(CAMERA_ID)).thenReturn(Optional.of(camera));

        when(auditLogRepository.save(any(AuditLog.class))).thenAnswer(invocation -> invocation.getArgument(0));

        when(signalementRepository.save(any(Signalement.class))).thenAnswer(invocation -> {
            Signalement entity = invocation.getArgument(0);
            if (entity.getId() == null) {
                ReflectionTestUtils.setField(entity, "id", signalementSeq.getAndIncrement());
            }
            if (entity.getCreatedAt() == null) {
                ReflectionTestUtils.setField(entity, "createdAt", Instant.now());
            }
            signalementStore.put(entity.getId(), entity);
            return entity;
        });

        when(signalementRepository.findById(anyLong())).thenAnswer(invocation -> {
            Long id = invocation.getArgument(0);
            return Optional.ofNullable(signalementStore.get(id));
        });

        when(signalementRepository.existsByMatriculeAndStatut(anyString(), any(SignalementStatus.class)))
                .thenAnswer(invocation -> {
                    String matricule = invocation.getArgument(0);
                    SignalementStatus statut = invocation.getArgument(1);
                    return signalementStore.values().stream()
                            .anyMatch(s -> matricule.equals(s.getMatricule()) && statut == s.getStatut());
                });

        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(anyString(), any(SignalementStatus.class)))
                .thenAnswer(invocation -> {
                    String matricule = invocation.getArgument(0);
                    SignalementStatus statut = invocation.getArgument(1);
                    return signalementStore.values().stream()
                            .filter(s -> matricule.equals(s.getMatricule()) && statut == s.getStatut())
                            .max(Comparator.comparing(Signalement::getCreatedAt));
                });

        when(detectionRepository.findByEventId(anyString())).thenAnswer(invocation -> {
            String eventId = invocation.getArgument(0);
            return Optional.ofNullable(detectionStore.get(eventId));
        });

        when(detectionRepository.saveAndFlush(any(Detection.class))).thenAnswer(invocation -> {
            Detection detection = invocation.getArgument(0);
            if (detection.getId() == null) {
                ReflectionTestUtils.setField(detection, "id", detectionSeq.getAndIncrement());
            }
            detectionStore.put(detection.getEventId(), detection);
            return detection;
        });

        when(alerteRepository.save(any(Alerte.class))).thenAnswer(invocation -> {
            Alerte alerte = invocation.getArgument(0);
            if (alerte.getId() == null) {
                ReflectionTestUtils.setField(alerte, "id", alerteSeq.getAndIncrement());
            }
            if (alerte.getCreatedAt() == null) {
                ReflectionTestUtils.setField(alerte, "createdAt", Instant.now());
            }
            return alerte;
        });
    }
}
