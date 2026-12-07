package com.smartroad.controller;

import com.smartroad.dto.DetectionIngestionRequest;
import com.smartroad.dto.DetectionIngestionResponse;
import com.smartroad.service.DetectionIngestionService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/internal/detections")
public class InternalDetectionController {

    private final DetectionIngestionService detectionIngestionService;

    public InternalDetectionController(DetectionIngestionService detectionIngestionService) {
        this.detectionIngestionService = detectionIngestionService;
    }

    @PostMapping
    public ResponseEntity<DetectionIngestionResponse> ingest(@Valid @RequestBody DetectionIngestionRequest request) {
        DetectionIngestionResponse response = detectionIngestionService.ingest(request);
        HttpStatus status = response.duplicate() ? HttpStatus.OK : HttpStatus.CREATED;
        return ResponseEntity.status(status).body(response);
    }
}
