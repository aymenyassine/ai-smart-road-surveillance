package com.smartroad.dto;

public record FieldValidationError(
        String field,
        String message
) {
}
