package com.smartroad.service;

import com.smartroad.domain.Detection;
import com.smartroad.domain.Signalement;

import java.util.Optional;

@FunctionalInterface
public interface AlertEvaluationRule {

    Optional<AlertEvaluationResult> evaluate(Detection detection, Signalement activeSignalement);
}
