package com.smartroad.service;

import com.smartroad.domain.AlertType;
import com.smartroad.domain.Signalement;

public record AlertEvaluationResult(AlertType typeAlerte, Signalement signalement) {
}
