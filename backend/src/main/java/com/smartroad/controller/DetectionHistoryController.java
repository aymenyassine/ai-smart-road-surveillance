package com.smartroad.controller;

import com.smartroad.dto.DetectionHistoryItemResponse;
import com.smartroad.dto.PageResponse;
import com.smartroad.service.DetectionHistoryService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;

@RestController
@RequestMapping("/api/v1/detections")
public class DetectionHistoryController {

    private final DetectionHistoryService detectionHistoryService;

    public DetectionHistoryController(DetectionHistoryService detectionHistoryService) {
        this.detectionHistoryService = detectionHistoryService;
    }

    @GetMapping
    public PageResponse<DetectionHistoryItemResponse> listDetections(
            @RequestParam(required = false) String matricule,
            @RequestParam(required = false) String cameraId,
            @RequestParam(required = false) Instant from,
            @RequestParam(required = false) Instant to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return detectionHistoryService.listDetections(matricule, cameraId, from, to, page, size);
    }
}
