package com.smartroad.event;

import com.smartroad.dto.AlertListItemResponse;

import java.util.Objects;

public record AlertCreatedEvent(AlertListItemResponse alert) {

    public AlertCreatedEvent {
        Objects.requireNonNull(alert, "alert must not be null");
    }
}
