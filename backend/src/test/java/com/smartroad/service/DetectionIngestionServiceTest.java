package com.smartroad.service;

import com.smartroad.config.SmartRoadOcrProperties;
import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;
import com.smartroad.domain.Alerte;
import com.smartroad.domain.Camera;
import com.smartroad.domain.Detection;
import com.smartroad.domain.Signalement;
import com.smartroad.domain.SignalementStatus;
import com.smartroad.dto.AlertSummaryResponse;
import com.smartroad.dto.DetectionIngestionRequest;
import com.smartroad.dto.DetectionIngestionResponse;
import com.smartroad.event.AlertCreatedEvent;
import com.smartroad.exception.CameraNotFoundException;
import com.smartroad.mapper.AlertMapper;
import com.smartroad.repository.AlerteRepository;
import com.smartroad.repository.CameraRepository;
import com.smartroad.repository.DetectionRepository;
import com.smartroad.repository.SignalementRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DetectionIngestionServiceTest {

    private static final String CAMERA_ID = "cam-casa-01";
    private static final Instant CAPTURED_AT = Instant.parse("2026-04-20T10:15:30Z");
    private static final Instant ALERT_CREATED_AT = Instant.parse("2026-04-20T10:15:31Z");

    @Mock
    private CameraRepository cameraRepository;

    @Mock
    private SignalementRepository signalementRepository;

    @Mock
    private DetectionRepository detectionRepository;

    @Mock
    private AlerteRepository alerteRepository;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    private DetectionPersistenceService persistenceService;
    private DetectionIngestionService ingestionService;

    @BeforeEach
    void setUp() {
        persistenceService = new DetectionPersistenceService(
                cameraRepository,
                new AlertEvaluationService(signalementRepository, new SmartRoadOcrProperties(0.75)),
                detectionRepository,
                alerteRepository,
                new PlateNormalizer(),
                new AlertMapper(),
                eventPublisher
        );
        ingestionService = new DetectionIngestionService(persistenceService);
    }

    @Test
    void ingestMatchingPlatePersistsDetectionAndCreatesVehicleMatchAlert() {
        Camera camera = new Camera(CAMERA_ID, "Casablanca Nord", 33.5731, -7.5898);
        Signalement signalement = buildSignalement(42L, "48021|ب|6");
        DetectionIngestionRequest request = buildRequest("evt-match-001", CAMERA_ID, " 48021 | ب | 6 ");

        when(detectionRepository.findByEventId("evt-match-001")).thenReturn(Optional.empty());
        when(cameraRepository.findById(CAMERA_ID)).thenReturn(Optional.of(camera));
        when(detectionRepository.saveAndFlush(any(Detection.class))).thenAnswer(invocation -> {
            Detection detection = invocation.getArgument(0);
            ReflectionTestUtils.setField(detection, "id", 101L);
            return detection;
        });
        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "48021|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.of(signalement));
        when(alerteRepository.save(any(Alerte.class))).thenAnswer(invocation -> {
            Alerte alerte = invocation.getArgument(0);
            ReflectionTestUtils.setField(alerte, "id", 501L);
            ReflectionTestUtils.setField(alerte, "createdAt", ALERT_CREATED_AT);
            return alerte;
        });

        DetectionIngestionResponse response = ingestionService.ingest(request);

        assertThat(response.detectionId()).isEqualTo(101L);
        assertThat(response.eventId()).isEqualTo("evt-match-001");
        assertThat(response.cameraId()).isEqualTo(CAMERA_ID);
        assertThat(response.matriculeLu()).isEqualTo("48021|ب|6");
        assertThat(response.duplicate()).isFalse();
        assertThat(response.alert()).isNotNull();
        assertThat(response.alert().alertId()).isEqualTo(501L);
        assertThat(response.alert().signalementId()).isEqualTo(42L);
        assertThat(response.alert().typeAlerte()).isEqualTo(AlertType.VEHICLE_MATCH);
        assertThat(response.alert().statut()).isEqualTo(AlertStatus.NEW);

        ArgumentCaptor<Alerte> alerteCaptor = ArgumentCaptor.forClass(Alerte.class);
        verify(detectionRepository).saveAndFlush(any(Detection.class));
        verify(alerteRepository).save(alerteCaptor.capture());
        assertThat(alerteCaptor.getValue().getTypeAlerte()).isEqualTo(AlertType.VEHICLE_MATCH);
        assertThat(alerteCaptor.getValue().getStatut()).isEqualTo(AlertStatus.NEW);
        verify(eventPublisher).publishEvent(any(AlertCreatedEvent.class));
    }

    @Test
    void ingestUnwantedPlatePersistsDetectionWithoutCreatingAlert() {
        Camera camera = new Camera(CAMERA_ID, "Casablanca Nord", 33.5731, -7.5898);
        DetectionIngestionRequest request = buildRequest("evt-normal-001", CAMERA_ID, "71463|ب|6");

        when(detectionRepository.findByEventId("evt-normal-001")).thenReturn(Optional.empty());
        when(cameraRepository.findById(CAMERA_ID)).thenReturn(Optional.of(camera));
        when(detectionRepository.saveAndFlush(any(Detection.class))).thenAnswer(invocation -> {
            Detection detection = invocation.getArgument(0);
            ReflectionTestUtils.setField(detection, "id", 102L);
            return detection;
        });
        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "71463|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.empty());

        DetectionIngestionResponse response = ingestionService.ingest(request);

        assertThat(response.detectionId()).isEqualTo(102L);
        assertThat(response.matriculeLu()).isEqualTo("71463|ب|6");
        assertThat(response.duplicate()).isFalse();
        assertThat(response.alert()).isNull();

        verify(detectionRepository).saveAndFlush(any(Detection.class));
        verify(alerteRepository, never()).save(any(Alerte.class));
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void ingestSequentialDuplicateReturnsExistingDetectionAndAlertWithoutSaving() {
        Camera camera = new Camera(CAMERA_ID, "Casablanca Nord", 33.5731, -7.5898);
        Detection existingDetection = buildDetection(201L, "evt-dup-001", camera, "48021|ب|6");
        Signalement signalement = buildSignalement(42L, "48021|ب|6");
        Alerte existingAlert = buildAlerte(601L, existingDetection, signalement);
        DetectionIngestionRequest request = buildRequest("evt-dup-001", CAMERA_ID, "48021|ب|6");

        when(detectionRepository.findByEventId("evt-dup-001")).thenReturn(Optional.of(existingDetection));
        when(alerteRepository.findFirstByDetectionId(201L)).thenReturn(Optional.of(existingAlert));

        DetectionIngestionResponse response = ingestionService.ingest(request);

        assertThat(response.detectionId()).isEqualTo(201L);
        assertThat(response.eventId()).isEqualTo("evt-dup-001");
        assertThat(response.duplicate()).isTrue();
        assertThat(response.alert()).isNotNull();
        assertThat(response.alert().alertId()).isEqualTo(601L);
        assertThat(response.alert().typeAlerte()).isEqualTo(AlertType.VEHICLE_MATCH);
        assertThat(response.alert().statut()).isEqualTo(AlertStatus.NEW);

        verify(detectionRepository, never()).saveAndFlush(any(Detection.class));
        verify(alerteRepository, never()).save(any(Alerte.class));
        verifyNoInteractions(cameraRepository, signalementRepository, eventPublisher);
    }

    @Test
    void ingestConcurrentDuplicateRecoversViaFindExistingByEventId() {
        DetectionPersistenceService mockPersistenceService = mock(DetectionPersistenceService.class);
        DetectionIngestionService serviceUnderTest = new DetectionIngestionService(mockPersistenceService);
        DetectionIngestionRequest request = buildRequest("evt-race-001", CAMERA_ID, "48021|ب|6");

        DetectionIngestionResponse existingResponse = new DetectionIngestionResponse(
                301L,
                "evt-race-001",
                CAMERA_ID,
                CAPTURED_AT,
                "48021|ب|6",
                true,
                new AlertSummaryResponse(701L, 42L, AlertType.VEHICLE_MATCH, AlertStatus.NEW, ALERT_CREATED_AT)
        );

        when(mockPersistenceService.persistNewOrReturnExisting(request))
                .thenThrow(new DataIntegrityViolationException("duplicate key value violates unique constraint"));
        when(mockPersistenceService.findExistingByEventId("evt-race-001"))
                .thenReturn(Optional.of(existingResponse));

        DetectionIngestionResponse response = serviceUnderTest.ingest(request);

        assertThat(response.duplicate()).isTrue();
        assertThat(response.detectionId()).isEqualTo(301L);
        assertThat(response.alert()).isNotNull();
        assertThat(response.alert().alertId()).isEqualTo(701L);
        verify(mockPersistenceService).findExistingByEventId("evt-race-001");
    }

    @Test
    void ingestUnknownCameraThrowsCameraNotFoundException() {
        DetectionIngestionRequest request = buildRequest("evt-unknown-cam", "cam-inexistante", "48021|ب|6");

        when(detectionRepository.findByEventId("evt-unknown-cam")).thenReturn(Optional.empty());
        when(cameraRepository.findById("cam-inexistante")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> ingestionService.ingest(request))
                .isInstanceOf(CameraNotFoundException.class)
                .hasMessageContaining("cam-inexistante");

        verify(detectionRepository, never()).saveAndFlush(any(Detection.class));
        verifyNoInteractions(signalementRepository, alerteRepository, eventPublisher);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void ingestNullOrBlankPlatePersistsDetectionWithoutQueryingSignalements(String rawPlate) {
        Camera camera = new Camera(CAMERA_ID, "Casablanca Nord", 33.5731, -7.5898);
        DetectionIngestionRequest request = buildRequest("evt-no-plate", CAMERA_ID, rawPlate);

        when(detectionRepository.findByEventId("evt-no-plate")).thenReturn(Optional.empty());
        when(cameraRepository.findById(CAMERA_ID)).thenReturn(Optional.of(camera));
        when(detectionRepository.saveAndFlush(any(Detection.class))).thenAnswer(invocation -> {
            Detection detection = invocation.getArgument(0);
            ReflectionTestUtils.setField(detection, "id", 103L);
            return detection;
        });

        DetectionIngestionResponse response = ingestionService.ingest(request);

        assertThat(response.detectionId()).isEqualTo(103L);
        assertThat(response.matriculeLu()).isNull();
        assertThat(response.duplicate()).isFalse();
        assertThat(response.alert()).isNull();

        verify(detectionRepository).saveAndFlush(any(Detection.class));
        verifyNoInteractions(signalementRepository, alerteRepository, eventPublisher);
    }

    @Test
    void ingestTrimsMarqueIaAndModeleIaAndPreservesConfianceMarque() {
        Camera camera = new Camera(CAMERA_ID, "Casablanca Nord", 33.5731, -7.5898);
        DetectionIngestionRequest request = buildRequest(
                "evt-brand-trim",
                CAMERA_ID,
                "71463|ب|6",
                "  Dacia  ",
                "  Logan ",
                0.88
        );

        when(detectionRepository.findByEventId("evt-brand-trim")).thenReturn(Optional.empty());
        when(cameraRepository.findById(CAMERA_ID)).thenReturn(Optional.of(camera));
        when(detectionRepository.saveAndFlush(any(Detection.class))).thenAnswer(invocation -> {
            Detection detection = invocation.getArgument(0);
            ReflectionTestUtils.setField(detection, "id", 104L);
            return detection;
        });
        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "71463|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.empty());

        DetectionIngestionResponse response = ingestionService.ingest(request);

        assertThat(response.detectionId()).isEqualTo(104L);
        assertThat(response.alert()).isNull();

        ArgumentCaptor<Detection> detectionCaptor = ArgumentCaptor.forClass(Detection.class);
        verify(detectionRepository).saveAndFlush(detectionCaptor.capture());
        Detection persisted = detectionCaptor.getValue();
        assertThat(persisted.getMarqueIa()).isEqualTo("Dacia");
        assertThat(persisted.getModeleIa()).isEqualTo("Logan");
        assertThat(persisted.getConfianceMarque()).isEqualTo(0.88);
    }

    @Test
    void ingestNormalizesBlankMarqueIaAndModeleIaToNull() {
        Camera camera = new Camera(CAMERA_ID, "Casablanca Nord", 33.5731, -7.5898);
        DetectionIngestionRequest request = buildRequest(
                "evt-brand-blank",
                CAMERA_ID,
                "71463|ب|6",
                "   ",
                "   ",
                null
        );

        when(detectionRepository.findByEventId("evt-brand-blank")).thenReturn(Optional.empty());
        when(cameraRepository.findById(CAMERA_ID)).thenReturn(Optional.of(camera));
        when(detectionRepository.saveAndFlush(any(Detection.class))).thenAnswer(invocation -> {
            Detection detection = invocation.getArgument(0);
            ReflectionTestUtils.setField(detection, "id", 105L);
            return detection;
        });
        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "71463|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.empty());

        ingestionService.ingest(request);

        ArgumentCaptor<Detection> detectionCaptor = ArgumentCaptor.forClass(Detection.class);
        verify(detectionRepository).saveAndFlush(detectionCaptor.capture());
        Detection persisted = detectionCaptor.getValue();
        assertThat(persisted.getMarqueIa()).isNull();
        assertThat(persisted.getModeleIa()).isNull();
        assertThat(persisted.getConfianceMarque()).isNull();
    }

    @Test
    void ingestWithBrandModelMismatchCreatesAttributeMismatchAlertAndPublishesEvent() {
        Camera camera = new Camera(CAMERA_ID, "Casablanca Nord", 33.5731, -7.5898);
        Signalement signalement = buildSignalement(42L, "48021|ب|6");
        ReflectionTestUtils.setField(signalement, "categorie", "car");
        ReflectionTestUtils.setField(signalement, "couleur", "white");
        ReflectionTestUtils.setField(signalement, "marque", "Dacia");
        ReflectionTestUtils.setField(signalement, "modele", "Logan");

        DetectionIngestionRequest request = buildRequest(
                "evt-brand-mismatch",
                CAMERA_ID,
                "48021|ب|6",
                "Renault",
                "Clio",
                0.86
        );

        when(detectionRepository.findByEventId("evt-brand-mismatch")).thenReturn(Optional.empty());
        when(cameraRepository.findById(CAMERA_ID)).thenReturn(Optional.of(camera));
        when(detectionRepository.saveAndFlush(any(Detection.class))).thenAnswer(invocation -> {
            Detection detection = invocation.getArgument(0);
            ReflectionTestUtils.setField(detection, "id", 106L);
            return detection;
        });
        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "48021|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.of(signalement));
        when(alerteRepository.save(any(Alerte.class))).thenAnswer(invocation -> {
            Alerte alerte = invocation.getArgument(0);
            ReflectionTestUtils.setField(alerte, "id", 506L);
            ReflectionTestUtils.setField(alerte, "createdAt", ALERT_CREATED_AT);
            return alerte;
        });

        DetectionIngestionResponse response = ingestionService.ingest(request);

        assertThat(response.detectionId()).isEqualTo(106L);
        assertThat(response.duplicate()).isFalse();
        assertThat(response.alert()).isNotNull();
        assertThat(response.alert().alertId()).isEqualTo(506L);
        assertThat(response.alert().signalementId()).isEqualTo(42L);
        assertThat(response.alert().typeAlerte()).isEqualTo(AlertType.ATTRIBUTE_MISMATCH);
        assertThat(response.alert().statut()).isEqualTo(AlertStatus.NEW);

        ArgumentCaptor<Alerte> alerteCaptor = ArgumentCaptor.forClass(Alerte.class);
        verify(alerteRepository).save(alerteCaptor.capture());
        assertThat(alerteCaptor.getValue().getTypeAlerte()).isEqualTo(AlertType.ATTRIBUTE_MISMATCH);

        ArgumentCaptor<AlertCreatedEvent> eventCaptor = ArgumentCaptor.forClass(AlertCreatedEvent.class);
        verify(eventPublisher).publishEvent(eventCaptor.capture());
        assertThat(eventCaptor.getValue().alert().id()).isEqualTo(506L);
        assertThat(eventCaptor.getValue().alert().typeAlerte()).isEqualTo(AlertType.ATTRIBUTE_MISMATCH);
    }

    private DetectionIngestionRequest buildRequest(String eventId, String cameraId, String matriculeLu) {
        return buildRequest(eventId, cameraId, matriculeLu, null, null, null);
    }

    private DetectionIngestionRequest buildRequest(
            String eventId,
            String cameraId,
            String matriculeLu,
            String marqueIa,
            String modeleIa,
            Double confianceMarque
    ) {
        return new DetectionIngestionRequest(
                eventId,
                cameraId,
                CAPTURED_AT,
                matriculeLu,
                "car",
                "white",
                0.94,
                0.89,
                "detections/2026/04/20/" + eventId + ".jpg",
                marqueIa,
                modeleIa,
                confianceMarque
        );
    }

    private Signalement buildSignalement(Long id, String matricule) {
        Signalement signalement = new Signalement(matricule, "Véhicule recherché", SignalementStatus.ACTIF);
        ReflectionTestUtils.setField(signalement, "id", id);
        return signalement;
    }

    private Detection buildDetection(Long id, String eventId, Camera camera, String matricule) {
        Detection detection = new Detection(
                eventId,
                camera,
                CAPTURED_AT,
                matricule,
                "car",
                "white",
                0.94,
                0.89,
                "detections/2026/04/20/" + eventId + ".jpg"
        );
        ReflectionTestUtils.setField(detection, "id", id);
        return detection;
    }

    private Alerte buildAlerte(Long id, Detection detection, Signalement signalement) {
        Alerte alerte = new Alerte(detection, signalement, AlertType.VEHICLE_MATCH, AlertStatus.NEW);
        ReflectionTestUtils.setField(alerte, "id", id);
        ReflectionTestUtils.setField(alerte, "createdAt", ALERT_CREATED_AT);
        return alerte;
    }
}
