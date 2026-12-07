package com.smartroad.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class PlateNormalizerTest {

    private final PlateNormalizer plateNormalizer = new PlateNormalizer();

    @Test
    void normalizeRemovesWhitespaceAroundMoroccanPlateSeparators() {
        String normalized = plateNormalizer.normalize(" 48021 | ب | 6 ");

        assertThat(normalized).isEqualTo("48021|ب|6");
    }

    @Test
    void normalizeKeepsAlreadyNormalizedMoroccanPlateUnchanged() {
        String normalized = plateNormalizer.normalize("48021|ب|6");

        assertThat(normalized).isEqualTo("48021|ب|6");
    }

    @Test
    void normalizeTrimsAndUppercasesAlphanumericPlate() {
        String normalized = plateNormalizer.normalize(" pfa-001 ");

        assertThat(normalized).isEqualTo("PFA-001");
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   ", "\t\n"})
    void normalizeReturnsNullForNullOrBlankInput(String rawPlate) {
        String normalized = plateNormalizer.normalize(rawPlate);

        assertThat(normalized).isNull();
    }
}
