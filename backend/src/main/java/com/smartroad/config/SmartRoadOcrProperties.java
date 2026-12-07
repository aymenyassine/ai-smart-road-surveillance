package com.smartroad.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "smartroad.ocr")
public record SmartRoadOcrProperties(double confidenceThreshold) {

    public SmartRoadOcrProperties {
        if (confidenceThreshold <= 0.0 || confidenceThreshold > 1.0) {
            throw new IllegalArgumentException(
                    "smartroad.ocr.confidence-threshold must be in (0.0, 1.0]"
            );
        }
    }
}
