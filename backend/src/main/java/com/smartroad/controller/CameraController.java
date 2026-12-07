package com.smartroad.controller;

import com.smartroad.dto.CameraCreateRequest;
import com.smartroad.dto.CameraResponse;
import com.smartroad.dto.CameraUpdateRequest;
import com.smartroad.service.CameraService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/cameras")
public class CameraController {

    private final CameraService cameraService;

    public CameraController(CameraService cameraService) {
        this.cameraService = cameraService;
    }

    @GetMapping
    public List<CameraResponse> listCameras(@RequestParam(defaultValue = "true") boolean activeOnly) {
        return cameraService.listCameras(activeOnly);
    }

    @GetMapping("/{id}")
    public CameraResponse getCamera(@PathVariable String id) {
        return cameraService.getCamera(id);
    }

    @PostMapping
    public ResponseEntity<CameraResponse> createCamera(@Valid @RequestBody CameraCreateRequest request) {
        CameraResponse created = cameraService.create(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/{id}")
    public CameraResponse updateCamera(
            @PathVariable String id,
            @Valid @RequestBody CameraUpdateRequest request
    ) {
        return cameraService.update(id, request);
    }
}
