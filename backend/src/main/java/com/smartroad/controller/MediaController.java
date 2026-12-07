package com.smartroad.controller;

import com.smartroad.dto.PresignedUrlResponse;
import com.smartroad.service.MediaService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
public class MediaController {

    private final MediaService mediaService;

    public MediaController(MediaService mediaService) {
        this.mediaService = mediaService;
    }

    @GetMapping("/detections/{id}/capture-url")
    public PresignedUrlResponse getDetectionCaptureUrl(@PathVariable Long id) {
        return mediaService.getDetectionCaptureUrl(id);
    }

    @GetMapping("/signalements/{id}/photo-url")
    public PresignedUrlResponse getSignalementPhotoUrl(@PathVariable Long id) {
        return mediaService.getSignalementPhotoUrl(id);
    }
}
