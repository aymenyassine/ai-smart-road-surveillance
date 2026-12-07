package com.smartroad.dto;

public record UploadedMediaResponse(
        String objectKey,
        String contentType,
        long size
) {
}
