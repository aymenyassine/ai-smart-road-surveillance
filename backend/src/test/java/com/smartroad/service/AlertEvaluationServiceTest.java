package com.smartroad.service;

import com.smartroad.config.SmartRoadOcrProperties;
import com.smartroad.domain.AlertType;
import com.smartroad.domain.Camera;
import com.smartroad.domain.Detection;
import com.smartroad.domain.Signalement;
import com.smartroad.domain.SignalementStatus;
import com.smartroad.repository.SignalementRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.Optional;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AlertEvaluationServiceTest {

    private static final Instant CAPTURED_AT = Instant.parse("2026-04-20T10:15:30Z");
    private static final double OCR_THRESHOLD = 0.75;

    @Mock
    private SignalementRepository signalementRepository;

    private AlertEvaluationService evaluationService;

    @BeforeEach
    void setUp() {
        evaluationService = new AlertEvaluationService(
                signalementRepository,
                new SmartRoadOcrProperties(OCR_THRESHOLD)
        );
    }

    @Test
    void evaluateActiveSignalementWithCompatibleAttributesReturnsVehicleMatch() {
        Detection detection = buildDetection("48021|ب|6", "car", "white", 0.91);
        Signalement signalement = buildSignalement(42L, "48021|ب|6", "CAR", "White");

        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "48021|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.of(signalement));

        Optional<AlertEvaluationResult> result = evaluationService.evaluate(detection);

        assertThat(result).isPresent();
        assertThat(result.get().typeAlerte()).isEqualTo(AlertType.VEHICLE_MATCH);
        assertThat(result.get().signalement()).isSameAs(signalement);
    }

    @Test
    void evaluateActiveSignalementWithColorMismatchReturnsAttributeMismatch() {
        Detection detection = buildDetection("48021|ب|6", "car", "black", 0.91);
        Signalement signalement = buildSignalement(42L, "48021|ب|6", "car", "white");

        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "48021|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.of(signalement));

        Optional<AlertEvaluationResult> result = evaluationService.evaluate(detection);

        assertThat(result).isPresent();
        assertThat(result.get().typeAlerte()).isEqualTo(AlertType.ATTRIBUTE_MISMATCH);
        assertThat(result.get().signalement()).isSameAs(signalement);
    }

    @Test
    void evaluateActiveSignalementWithCategoryMismatchReturnsAttributeMismatch() {
        Detection detection = buildDetection("48021|ب|6", "truck", "white", 0.91);
        Signalement signalement = buildSignalement(42L, "48021|ب|6", "car", "white");

        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "48021|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.of(signalement));

        Optional<AlertEvaluationResult> result = evaluationService.evaluate(detection);

        assertThat(result).isPresent();
        assertThat(result.get().typeAlerte()).isEqualTo(AlertType.ATTRIBUTE_MISMATCH);
        assertThat(result.get().signalement()).isSameAs(signalement);
    }

    @Test
    void evaluateActiveSignalementWithMarqueMismatchOnlyReturnsAttributeMismatch() {
        Detection detection = buildDetection("48021|ب|6", "car", "white", 0.91, "Renault", "Logan", 0.88);
        Signalement signalement = buildSignalement(42L, "48021|ب|6", "car", "white", "Dacia", "Logan");

        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "48021|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.of(signalement));

        Optional<AlertEvaluationResult> result = evaluationService.evaluate(detection);

        assertThat(result).isPresent();
        assertThat(result.get().typeAlerte()).isEqualTo(AlertType.ATTRIBUTE_MISMATCH);
        assertThat(result.get().signalement()).isSameAs(signalement);
    }

    @Test
    void evaluateActiveSignalementWithModeleMismatchOnlyReturnsAttributeMismatch() {
        Detection detection = buildDetection("48021|ب|6", "car", "white", 0.91, "Dacia", "Sandero", 0.88);
        Signalement signalement = buildSignalement(42L, "48021|ب|6", "car", "white", "Dacia", "Logan");

        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "48021|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.of(signalement));

        Optional<AlertEvaluationResult> result = evaluationService.evaluate(detection);

        assertThat(result).isPresent();
        assertThat(result.get().typeAlerte()).isEqualTo(AlertType.ATTRIBUTE_MISMATCH);
        assertThat(result.get().signalement()).isSameAs(signalement);
    }

    @Test
    void evaluateActiveSignalementWithCaseAndWhitespaceInsensitiveMarqueAndModeleReturnsVehicleMatch() {
        Detection detection = buildDetection("48021|ب|6", "car", "white", 0.91, "  dacia ", " LOGAN ", 0.88);
        Signalement signalement = buildSignalement(42L, "48021|ب|6", "car", "white", "DACIA", "logan");

        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "48021|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.of(signalement));

        Optional<AlertEvaluationResult> result = evaluationService.evaluate(detection);

        assertThat(result).isPresent();
        assertThat(result.get().typeAlerte()).isEqualTo(AlertType.VEHICLE_MATCH);
        assertThat(result.get().signalement()).isSameAs(signalement);
    }

    @ParameterizedTest
    @MethodSource("nonObservableBrandModelCases")
    void evaluateActiveSignalementWithNullOrBlankMarqueOrModeleOnOneSideReturnsVehicleMatch(
            String detectedMarque,
            String reportedMarque,
            String detectedModele,
            String reportedModele
    ) {
        Detection detection = buildDetection(
                "48021|ب|6", "car", "white", 0.91, detectedMarque, detectedModele, 0.85
        );
        Signalement signalement = buildSignalement(
                42L, "48021|ب|6", "car", "white", reportedMarque, reportedModele
        );

        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "48021|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.of(signalement));

        Optional<AlertEvaluationResult> result = evaluationService.evaluate(detection);

        assertThat(result).isPresent();
        assertThat(result.get().typeAlerte()).isEqualTo(AlertType.VEHICLE_MATCH);
        assertThat(result.get().signalement()).isSameAs(signalement);
    }

    private static Stream<Arguments> nonObservableBrandModelCases() {
        return Stream.of(
                Arguments.of(null, "Dacia", "Logan", "Logan"),
                Arguments.of("   ", "Dacia", "Logan", "Logan"),
                Arguments.of("Dacia", null, "Logan", "Logan"),
                Arguments.of("Dacia", "   ", "Logan", "Logan"),
                Arguments.of("Dacia", "Dacia", null, "Logan"),
                Arguments.of("Dacia", "Dacia", "   ", "Logan"),
                Arguments.of("Dacia", "Dacia", "Logan", null),
                Arguments.of("Dacia", "Dacia", "Logan", "   ")
        );
    }

    @Test
    void evaluateActiveSignalementWithBrandModelMismatchAndLowOcrPrioritizesAttributeMismatch() {
        Detection detection = buildDetection("48021|ب|6", "car", "white", 0.60, "Renault", "Clio", 0.87);
        Signalement signalement = buildSignalement(42L, "48021|ب|6", "car", "white", "Dacia", "Logan");

        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "48021|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.of(signalement));

        Optional<AlertEvaluationResult> result = evaluationService.evaluate(detection);

        assertThat(result).isPresent();
        assertThat(result.get().typeAlerte()).isEqualTo(AlertType.ATTRIBUTE_MISMATCH);
        assertThat(result.get().signalement()).isSameAs(signalement);
    }

    @Test
    void evaluateNoActiveSignalementWithLowOcrConfidenceReturnsLowConfidenceAlert() {
        Detection detection = buildDetection("71463|ب|6", "car", "white", 0.62);

        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "71463|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.empty());

        Optional<AlertEvaluationResult> result = evaluationService.evaluate(detection);

        assertThat(result).isPresent();
        assertThat(result.get().typeAlerte()).isEqualTo(AlertType.LOW_CONFIDENCE);
        assertThat(result.get().signalement()).isNull();
    }

    @ParameterizedTest
    @ValueSource(doubles = {0.75, 0.92})
    void evaluateNoActiveSignalementWithSufficientOcrConfidenceReturnsEmpty(double ocrConfidence) {
        Detection detection = buildDetection("71463|ب|6", "car", "white", ocrConfidence);

        when(signalementRepository.findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
                "71463|ب|6", SignalementStatus.ACTIF
        )).thenReturn(Optional.empty());

        Optional<AlertEvaluationResult> result = evaluationService.evaluate(detection);

        assertThat(result).isEmpty();
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void evaluateNullOrBlankPlateWithLowOcrConfidenceReturnsLowConfidenceWithoutQueryingRepository(String plate) {
        Detection detection = buildDetection(plate, "car", "white", 0.50);

        Optional<AlertEvaluationResult> result = evaluationService.evaluate(detection);

        assertThat(result).isPresent();
        assertThat(result.get().typeAlerte()).isEqualTo(AlertType.LOW_CONFIDENCE);
        assertThat(result.get().signalement()).isNull();
        verifyNoInteractions(signalementRepository);
    }

    private Detection buildDetection(String plate, String categorie, String couleur, Double confianceOcr) {
        return buildDetection(plate, categorie, couleur, confianceOcr, null, null, null);
    }

    private Detection buildDetection(
            String plate,
            String categorie,
            String couleur,
            Double confianceOcr,
            String marqueIa,
            String modeleIa,
            Double confianceMarque
    ) {
        Camera camera = new Camera("cam-casa-01", "Casablanca Nord", 33.5731, -7.5898);
        return new Detection(
                "evt-eval-001",
                camera,
                CAPTURED_AT,
                plate,
                categorie,
                couleur,
                0.94,
                confianceOcr,
                "detections/2026/04/20/evt-eval-001.jpg",
                marqueIa,
                modeleIa,
                confianceMarque
        );
    }

    private Signalement buildSignalement(Long id, String plate, String categorie, String couleur) {
        return buildSignalement(id, plate, categorie, couleur, null, null);
    }

    private Signalement buildSignalement(
            Long id,
            String plate,
            String categorie,
            String couleur,
            String marque,
            String modele
    ) {
        Signalement signalement = new Signalement(plate, "Véhicule recherché", SignalementStatus.ACTIF);
        ReflectionTestUtils.setField(signalement, "id", id);
        ReflectionTestUtils.setField(signalement, "categorie", categorie);
        ReflectionTestUtils.setField(signalement, "couleur", couleur);
        ReflectionTestUtils.setField(signalement, "marque", marque);
        ReflectionTestUtils.setField(signalement, "modele", modele);
        return signalement;
    }
}
