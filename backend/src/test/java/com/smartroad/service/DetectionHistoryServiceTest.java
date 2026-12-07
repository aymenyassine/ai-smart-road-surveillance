package com.smartroad.service;

import com.smartroad.domain.Camera;
import com.smartroad.domain.Detection;
import com.smartroad.domain.Signalement;
import com.smartroad.dto.DetectionHistoryItemResponse;
import com.smartroad.dto.PageResponse;
import com.smartroad.mapper.DetectionMapper;
import com.smartroad.repository.DetectionRepository;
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
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DetectionHistoryServiceTest {

    private static final Instant FROM = Instant.parse("2026-04-20T08:00:00Z");
    private static final Instant CAPTURED_AT = Instant.parse("2026-04-20T10:15:30Z");
    private static final Instant CREATED_AT = Instant.parse("2026-04-20T10:15:31Z");
    private static final Instant TO = Instant.parse("2026-04-20T12:00:00Z");

    @Mock
    private DetectionRepository detectionRepository;

    private DetectionHistoryService detectionHistoryService;

    @BeforeEach
    void setUp() {
        detectionHistoryService = new DetectionHistoryService(
                detectionRepository,
                new DetectionMapper(),
                new PlateNormalizer()
        );
    }

    @Test
    void listDetectionsNormalizesPlateTrimsCameraAndSortsByCapturedAtDesc() {
        Detection detection = buildDetection(101L, "evt-hist-101", "cam-casa-01", "Casablanca Nord", "48021|ب|6");
        Page<Detection> page = new PageImpl<>(List.of(detection));
        when(detectionRepository.findAllFiltered(
                eq("48021|ب|6"),
                eq("cam-casa-01"),
                eq(FROM),
                eq(TO),
                any(Pageable.class)
        )).thenReturn(page);

        PageResponse<DetectionHistoryItemResponse> response = detectionHistoryService.listDetections(
                "  48021 | ب | 6  ",
                "  cam-casa-01  ",
                FROM,
                TO,
                1,
                25
        );

        assertThat(response.content()).hasSize(1);
        DetectionHistoryItemResponse item = response.content().get(0);
        assertThat(item.id()).isEqualTo(101L);
        assertThat(item.eventId()).isEqualTo("evt-hist-101");
        assertThat(item.cameraId()).isEqualTo("cam-casa-01");
        assertThat(item.cameraNom()).isEqualTo("Casablanca Nord");
        assertThat(item.matriculeLu()).isEqualTo("48021|ب|6");
        assertThat(item.marqueIa()).isEqualTo("Dacia");
        assertThat(item.modeleIa()).isEqualTo("Logan");
        assertThat(item.confianceMarque()).isEqualTo(0.88);
        assertThat(item.capturedAt()).isEqualTo(CAPTURED_AT);
        assertThat(item.createdAt()).isEqualTo(CREATED_AT);

        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(detectionRepository).findAllFiltered(
                eq("48021|ب|6"),
                eq("cam-casa-01"),
                eq(FROM),
                eq(TO),
                pageableCaptor.capture()
        );
        Pageable pageable = pageableCaptor.getValue();
        assertThat(pageable.getPageNumber()).isEqualTo(1);
        assertThat(pageable.getPageSize()).isEqualTo(25);
        Sort.Order order = pageable.getSort().getOrderFor("capturedAt");
        assertThat(order).isNotNull();
        assertThat(order.getDirection()).isEqualTo(Sort.Direction.DESC);
    }

    @Test
    void listDetectionsClampsNegativePageAndOutOfRangeSizeAndNullifiesBlankFilters() {
        when(detectionRepository.findAllFiltered(
                isNull(),
                isNull(),
                isNull(),
                isNull(),
                any(Pageable.class)
        )).thenReturn(Page.empty());

        detectionHistoryService.listDetections("   ", " \t ", null, null, -5, 0);
        detectionHistoryService.listDetections(null, "", null, null, -1, 500);

        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(detectionRepository, org.mockito.Mockito.times(2))
                .findAllFiltered(isNull(), isNull(), isNull(), isNull(), pageableCaptor.capture());

        List<Pageable> captured = pageableCaptor.getAllValues();
        assertThat(captured.get(0).getPageNumber()).isZero();
        assertThat(captured.get(0).getPageSize()).isEqualTo(1);
        assertThat(captured.get(0).getSort().getOrderFor("capturedAt").getDirection()).isEqualTo(Sort.Direction.DESC);

        assertThat(captured.get(1).getPageNumber()).isZero();
        assertThat(captured.get(1).getPageSize()).isEqualTo(100);
        assertThat(captured.get(1).getSort().getOrderFor("capturedAt").getDirection()).isEqualTo(Sort.Direction.DESC);
    }

    @Test
    void listDetectionsRejectsFromAfterTo() {
        assertThatThrownBy(() -> detectionHistoryService.listDetections(null, null, TO, FROM, 0, 20))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("from")
                .hasMessageContaining("to");

        verifyNoInteractions(detectionRepository);
    }

    @Test
    void listDetectionsRejectsMatriculeLongerThan32Characters() {
        String oversizedMatricule = "A".repeat(Signalement.MAX_MATRICULE_LENGTH + 1);

        assertThatThrownBy(() -> detectionHistoryService.listDetections(oversizedMatricule, null, null, null, 0, 20))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("32");

        verifyNoInteractions(detectionRepository);
    }

    private Detection buildDetection(
            Long id,
            String eventId,
            String cameraId,
            String cameraNom,
            String matriculeLu
    ) {
        Camera camera = new Camera(cameraId, cameraNom, 33.5731, -7.5898, 6.0, 0.0, -20.0, 70.0, true);
        Detection detection = new Detection(
                eventId,
                camera,
                CAPTURED_AT,
                matriculeLu,
                "car",
                "white",
                0.94,
                0.89,
                "detections/2026/04/20/" + eventId + ".jpg",
                "Dacia",
                "Logan",
                0.88
        );
        ReflectionTestUtils.setField(detection, "id", id);
        ReflectionTestUtils.setField(detection, "createdAt", CREATED_AT);
        return detection;
    }
}
