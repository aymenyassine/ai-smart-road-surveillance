package com.smartroad.controller;

import com.smartroad.domain.SignalementStatus;
import com.smartroad.dto.PageResponse;
import com.smartroad.dto.SignalementCreateRequest;
import com.smartroad.dto.SignalementResponse;
import com.smartroad.dto.SignalementUpdateRequest;
import com.smartroad.service.SignalementService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/signalements")
public class SignalementController {

    private final SignalementService signalementService;

    public SignalementController(SignalementService signalementService) {
        this.signalementService = signalementService;
    }

    @GetMapping
    public PageResponse<SignalementResponse> listSignalements(
            @RequestParam(required = false) SignalementStatus statut,
            @RequestParam(required = false) String matricule,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return signalementService.listSignalements(statut, matricule, page, size);
    }

    @GetMapping("/{id}")
    public SignalementResponse getSignalement(@PathVariable Long id) {
        return signalementService.getSignalement(id);
    }

    @PostMapping
    public ResponseEntity<SignalementResponse> createSignalement(
            @Valid @RequestBody SignalementCreateRequest request,
            Authentication authentication
    ) {
        SignalementResponse created = signalementService.create(request, authentication);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/{id}")
    public SignalementResponse updateSignalement(
            @PathVariable Long id,
            @Valid @RequestBody SignalementUpdateRequest request,
            Authentication authentication
    ) {
        return signalementService.update(id, request, authentication);
    }

    @PostMapping("/{id}/close")
    public SignalementResponse closeSignalement(@PathVariable Long id, Authentication authentication) {
        return signalementService.close(id, authentication);
    }
}
