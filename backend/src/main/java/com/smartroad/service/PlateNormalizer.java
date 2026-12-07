package com.smartroad.service;

import org.springframework.stereotype.Component;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;

@Component
public class PlateNormalizer {

    private static final Pattern WHITESPACE_PATTERN = Pattern.compile("\\s+");

    public String normalize(String rawPlate) {
        if (rawPlate == null || rawPlate.isBlank()) {
            return null;
        }
        String nfc = Normalizer.normalize(rawPlate, Normalizer.Form.NFC);
        String compact = WHITESPACE_PATTERN.matcher(nfc).replaceAll("");
        if (compact.isEmpty()) {
            return null;
        }
        return compact.toUpperCase(Locale.ROOT);
    }
}
