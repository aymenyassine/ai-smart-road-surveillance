package com.smartroad.domain;

import com.smartroad.exception.SignalementAlreadyClosedException;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SignalementTransitionTest {

    private static final Instant CLOSED_AT = Instant.parse("2026-04-21T14:30:00Z");

    @Test
    void fullConstructorInitializesActiveStateAndNormalizesOptionalFields() {
        Signalement signalement = new Signalement(
                "  48021|ب|6  ",
                "  Dacia  ",
                "   ",
                "  BLANC ",
                "\t ",
                "  Véhicule volé à Casablanca  ",
                "  signalements/2026/04/RefPhoto_AbC.JPG  ",
                12L
        );

        assertThat(signalement.getMatricule()).isEqualTo("48021|ب|6");
        assertThat(signalement.getMarque()).isEqualTo("Dacia");
        assertThat(signalement.getModele()).isNull();
        assertThat(signalement.getCouleur()).isEqualTo("BLANC");
        assertThat(signalement.getCategorie()).isNull();
        assertThat(signalement.getMotif()).isEqualTo("Véhicule volé à Casablanca");
        assertThat(signalement.getPhotoRefKey()).isEqualTo("signalements/2026/04/RefPhoto_AbC.JPG");
        assertThat(signalement.getStatut()).isEqualTo(SignalementStatus.ACTIF);
        assertThat(signalement.getCreatedBy()).isEqualTo(12L);
        assertThat(signalement.getClosedAt()).isNull();
    }

    @Test
    void fullConstructorRejectsBlankOrOversizedMatriculeAndBlankMotif() {
        String tooLongMatricule = "A".repeat(Signalement.MAX_MATRICULE_LENGTH + 1);

        assertThatThrownBy(() -> new Signalement("   ", "Dacia", "Logan", "BLANC", "VOITURE", "Vol", null, 1L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("matricule");

        assertThatThrownBy(() -> new Signalement(null, "Dacia", "Logan", "BLANC", "VOITURE", "Vol", null, 1L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("matricule");

        assertThatThrownBy(() -> new Signalement(tooLongMatricule, "Dacia", "Logan", "BLANC", "VOITURE", "Vol", null, 1L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("32");

        assertThatThrownBy(() -> new Signalement("48021|ب|6", "Dacia", "Logan", "BLANC", "VOITURE", "   ", null, 1L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("motif");

        assertThatThrownBy(() -> new Signalement("48021|ب|6", "Dacia", "Logan", "BLANC", "VOITURE", null, null, 1L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("motif");
    }

    @Test
    void updateDetailsOnActiveSignalementUpdatesFieldsAndPreservesStatusAndCreator() {
        Signalement signalement = buildActiveSignalement(42L, 12L);

        signalement.updateDetails(
                " 99999|أ|1 ",
                "   ",
                "  Sandero  ",
                "\t",
                "  SUV  ",
                "  Délit de fuite confirmé  ",
                "   "
        );

        assertThat(signalement.getMatricule()).isEqualTo("99999|أ|1");
        assertThat(signalement.getMarque()).isNull();
        assertThat(signalement.getModele()).isEqualTo("Sandero");
        assertThat(signalement.getCouleur()).isNull();
        assertThat(signalement.getCategorie()).isEqualTo("SUV");
        assertThat(signalement.getMotif()).isEqualTo("Délit de fuite confirmé");
        assertThat(signalement.getPhotoRefKey()).isNull();
        assertThat(signalement.getStatut()).isEqualTo(SignalementStatus.ACTIF);
        assertThat(signalement.getCreatedBy()).isEqualTo(12L);
        assertThat(signalement.getClosedAt()).isNull();
    }

    @Test
    void updateDetailsOnClosedSignalementThrowsAndLeavesStateUnchanged() {
        Signalement signalement = buildActiveSignalement(43L, 12L);
        signalement.close(CLOSED_AT);

        assertThatThrownBy(() -> signalement.updateDetails(
                "99999|أ|1",
                "Renault",
                "Clio",
                "NOIR",
                "VOITURE",
                "Nouveau motif",
                "signalements/new.jpg"
        ))
                .isInstanceOf(SignalementAlreadyClosedException.class)
                .satisfies(ex -> assertThat(((SignalementAlreadyClosedException) ex).getSignalementId()).isEqualTo(43L));

        assertThat(signalement.getMatricule()).isEqualTo("48021|ب|6");
        assertThat(signalement.getMarque()).isEqualTo("Dacia");
        assertThat(signalement.getModele()).isEqualTo("Logan");
        assertThat(signalement.getCouleur()).isEqualTo("BLANC");
        assertThat(signalement.getCategorie()).isEqualTo("VOITURE");
        assertThat(signalement.getMotif()).isEqualTo("Véhicule volé");
        assertThat(signalement.getPhotoRefKey()).isEqualTo("signalements/ref.jpg");
        assertThat(signalement.getStatut()).isEqualTo(SignalementStatus.CLOS);
        assertThat(signalement.getClosedAt()).isEqualTo(CLOSED_AT);
    }

    @Test
    void closeOnActiveSignalementTransitionsToClosWithProvidedOrCurrentTimestamp() {
        Signalement withExplicitInstant = buildActiveSignalement(44L, 12L);
        withExplicitInstant.close(CLOSED_AT);

        assertThat(withExplicitInstant.getStatut()).isEqualTo(SignalementStatus.CLOS);
        assertThat(withExplicitInstant.getClosedAt()).isEqualTo(CLOSED_AT);

        Signalement withNullInstant = buildActiveSignalement(45L, 12L);
        Instant before = Instant.now();
        withNullInstant.close(null);
        Instant after = Instant.now();

        assertThat(withNullInstant.getStatut()).isEqualTo(SignalementStatus.CLOS);
        assertThat(withNullInstant.getClosedAt()).isNotNull();
        assertThat(withNullInstant.getClosedAt()).isBetween(before, after);
    }

    @Test
    void closeOnClosedSignalementThrowsAndPreservesOriginalClosedAt() {
        Signalement signalement = buildActiveSignalement(46L, 12L);
        signalement.close(CLOSED_AT);

        Instant laterInstant = CLOSED_AT.plusSeconds(3600);
        assertThatThrownBy(() -> signalement.close(laterInstant))
                .isInstanceOf(SignalementAlreadyClosedException.class)
                .satisfies(ex -> assertThat(((SignalementAlreadyClosedException) ex).getSignalementId()).isEqualTo(46L));

        assertThat(signalement.getStatut()).isEqualTo(SignalementStatus.CLOS);
        assertThat(signalement.getClosedAt()).isEqualTo(CLOSED_AT);
    }

    private Signalement buildActiveSignalement(Long id, Long createdBy) {
        Signalement signalement = new Signalement(
                "48021|ب|6",
                "Dacia",
                "Logan",
                "BLANC",
                "VOITURE",
                "Véhicule volé",
                "signalements/ref.jpg",
                createdBy
        );
        ReflectionTestUtils.setField(signalement, "id", id);
        return signalement;
    }
}
