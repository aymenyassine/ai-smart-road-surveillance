package com.smartroad.domain;

import com.smartroad.exception.InvalidAlertTransitionException;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AlerteTransitionTest {

    private static final Instant CAPTURED_AT = Instant.parse("2026-04-20T10:15:30Z");
    private static final Instant DECIDED_AT = Instant.parse("2026-04-20T10:20:00Z");

    @Test
    void startReviewTransitionsFromNewToUnderReview() {
        Alerte alerte = buildAlerte(10L, AlertStatus.NEW);

        alerte.startReview();

        assertThat(alerte.getStatut()).isEqualTo(AlertStatus.UNDER_REVIEW);
    }

    @Test
    void applyDecisionTransitionsFromNewToConfirmedAndRecordsDecisionMetadata() {
        Alerte alerte = buildAlerte(11L, AlertStatus.NEW);

        alerte.applyDecision(AlertDecision.CONFIRMED, "  Plaque confirmée visuellement  ", 7L, DECIDED_AT);

        assertThat(alerte.getStatut()).isEqualTo(AlertStatus.CONFIRMED);
        assertThat(alerte.getDecisionMotif()).isEqualTo("Plaque confirmée visuellement");
        assertThat(alerte.getDecidedBy()).isEqualTo(7L);
        assertThat(alerte.getDecidedAt()).isEqualTo(DECIDED_AT);
    }

    @Test
    void applyDecisionTransitionsFromUnderReviewToDismissedAndRecordsDecisionMetadata() {
        Alerte alerte = buildAlerte(12L, AlertStatus.UNDER_REVIEW);

        alerte.applyDecision(AlertDecision.DISMISSED, "Faux positif OCR", 9L, DECIDED_AT);

        assertThat(alerte.getStatut()).isEqualTo(AlertStatus.DISMISSED);
        assertThat(alerte.getDecisionMotif()).isEqualTo("Faux positif OCR");
        assertThat(alerte.getDecidedBy()).isEqualTo(9L);
        assertThat(alerte.getDecidedAt()).isEqualTo(DECIDED_AT);
    }

    @Test
    void startReviewFromUnderReviewThrowsInvalidAlertTransitionException() {
        Alerte alerte = buildAlerte(20L, AlertStatus.UNDER_REVIEW);

        assertThatThrownBy(alerte::startReview)
                .isInstanceOf(InvalidAlertTransitionException.class)
                .satisfies(ex -> {
                    InvalidAlertTransitionException transitionEx = (InvalidAlertTransitionException) ex;
                    assertThat(transitionEx.getAlertId()).isEqualTo(20L);
                    assertThat(transitionEx.getCurrentStatus()).isEqualTo(AlertStatus.UNDER_REVIEW);
                    assertThat(transitionEx.getTargetStatus()).isEqualTo(AlertStatus.UNDER_REVIEW);
                });

        assertThat(alerte.getStatut()).isEqualTo(AlertStatus.UNDER_REVIEW);
    }

    @Test
    void applyDecisionFromConfirmedToDismissedThrowsInvalidAlertTransitionException() {
        Alerte alerte = buildAlerte(21L, AlertStatus.CONFIRMED);

        assertThatThrownBy(() -> alerte.applyDecision(AlertDecision.DISMISSED, "Changement d'avis", 7L, DECIDED_AT))
                .isInstanceOf(InvalidAlertTransitionException.class)
                .satisfies(ex -> {
                    InvalidAlertTransitionException transitionEx = (InvalidAlertTransitionException) ex;
                    assertThat(transitionEx.getAlertId()).isEqualTo(21L);
                    assertThat(transitionEx.getCurrentStatus()).isEqualTo(AlertStatus.CONFIRMED);
                    assertThat(transitionEx.getTargetStatus()).isEqualTo(AlertStatus.DISMISSED);
                });

        assertThat(alerte.getStatut()).isEqualTo(AlertStatus.CONFIRMED);
    }

    @Test
    void startReviewFromDismissedThrowsInvalidAlertTransitionException() {
        Alerte alerte = buildAlerte(22L, AlertStatus.DISMISSED);

        assertThatThrownBy(alerte::startReview)
                .isInstanceOf(InvalidAlertTransitionException.class)
                .satisfies(ex -> {
                    InvalidAlertTransitionException transitionEx = (InvalidAlertTransitionException) ex;
                    assertThat(transitionEx.getAlertId()).isEqualTo(22L);
                    assertThat(transitionEx.getCurrentStatus()).isEqualTo(AlertStatus.DISMISSED);
                    assertThat(transitionEx.getTargetStatus()).isEqualTo(AlertStatus.UNDER_REVIEW);
                });

        assertThat(alerte.getStatut()).isEqualTo(AlertStatus.DISMISSED);
    }

    @Test
    void applyDecisionFromConfirmedToConfirmedThrowsInvalidAlertTransitionException() {
        Alerte alerte = buildAlerte(23L, AlertStatus.CONFIRMED);

        assertThatThrownBy(() -> alerte.applyDecision(AlertDecision.CONFIRMED, "Double confirmation", 7L, DECIDED_AT))
                .isInstanceOf(InvalidAlertTransitionException.class)
                .satisfies(ex -> {
                    InvalidAlertTransitionException transitionEx = (InvalidAlertTransitionException) ex;
                    assertThat(transitionEx.getAlertId()).isEqualTo(23L);
                    assertThat(transitionEx.getCurrentStatus()).isEqualTo(AlertStatus.CONFIRMED);
                    assertThat(transitionEx.getTargetStatus()).isEqualTo(AlertStatus.CONFIRMED);
                });

        assertThat(alerte.getStatut()).isEqualTo(AlertStatus.CONFIRMED);
    }

    private Alerte buildAlerte(Long id, AlertStatus status) {
        Camera camera = new Camera("cam-casa-01", "Casablanca Nord", 33.5731, -7.5898);
        Detection detection = new Detection(
                "evt-transition-" + id,
                camera,
                CAPTURED_AT,
                "48021|ب|6",
                "car",
                "white",
                0.94,
                0.89,
                "detections/2026/04/20/evt-" + id + ".jpg"
        );
        Alerte alerte = new Alerte(detection, null, AlertType.VEHICLE_MATCH, status);
        ReflectionTestUtils.setField(alerte, "id", id);
        return alerte;
    }
}
