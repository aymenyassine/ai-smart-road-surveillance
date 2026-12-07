package com.smartroad.controller;

import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;
import com.smartroad.dto.AlertDecisionRequest;
import com.smartroad.dto.AlertDetailResponse;
import com.smartroad.dto.AlertListItemResponse;
import com.smartroad.dto.PageResponse;
import com.smartroad.service.AlertSupervisionService;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/alerts")
public class AlertController {

    private final AlertSupervisionService alertSupervisionService;

    public AlertController(AlertSupervisionService alertSupervisionService) {
        this.alertSupervisionService = alertSupervisionService;
    }

    @GetMapping
    public PageResponse<AlertListItemResponse> listAlerts(
            @RequestParam(required = false) AlertStatus statut,
            @RequestParam(required = false) AlertType typeAlerte,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return alertSupervisionService.listAlerts(statut, typeAlerte, page, size);
    }

    @GetMapping("/{id}")
    public AlertDetailResponse getAlertDetail(@PathVariable Long id) {
        return alertSupervisionService.getAlertDetail(id);
    }

    @PostMapping("/{id}/review")
    public AlertDetailResponse startReview(@PathVariable Long id, Authentication authentication) {
        return alertSupervisionService.startReview(id, authentication);
    }

    @PostMapping("/{id}/decision")
    public AlertDetailResponse decide(
            @PathVariable Long id,
            @Valid @RequestBody AlertDecisionRequest request,
            Authentication authentication
    ) {
        return alertSupervisionService.decide(id, request, authentication);
    }
}
