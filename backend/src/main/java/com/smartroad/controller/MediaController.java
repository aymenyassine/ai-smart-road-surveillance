package com.smartroad.controller;

import com.smartroad.dto.PresignedUrlResponse;
import com.smartroad.dto.UploadedMediaResponse;
import com.smartroad.service.MediaService;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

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

    @PostMapping(value = "/signalements/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<UploadedMediaResponse> uploadSignalementPhoto(
            @RequestParam("file") MultipartFile file
    ) {
        UploadedMediaResponse uploaded = mediaService.uploadSignalementPhoto(file);
        return ResponseEntity.status(HttpStatus.CREATED).body(uploaded);
    }
}
