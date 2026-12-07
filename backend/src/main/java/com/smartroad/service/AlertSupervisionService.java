package com.smartroad.service;

import com.smartroad.domain.AlertDecision;
import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;
import com.smartroad.domain.Alerte;
import com.smartroad.domain.AuditAction;
import com.smartroad.domain.Utilisateur;
import com.smartroad.dto.AlertDecisionRequest;
import com.smartroad.dto.AlertDetailResponse;
import com.smartroad.dto.AlertListItemResponse;
import com.smartroad.dto.PageResponse;
import com.smartroad.exception.AlertNotFoundException;
import com.smartroad.mapper.AlertMapper;
import com.smartroad.repository.AlerteRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
public class AlertSupervisionService {

    private static final int MIN_PAGE_SIZE = 1;
    private static final int MAX_PAGE_SIZE = 100;
    private static final String DEFAULT_SORT_FIELD = "createdAt";
    private static final String AUDIT_TARGET_PREFIX = "ALERTE:";
    private static final String REVIEW_AUDIT_DETAILS = "Prise en charge par l'opérateur";

    private final AlerteRepository alerteRepository;
    private final AlertMapper alertMapper;
    private final CurrentUserService currentUserService;
    private final AuditLogService auditLogService;

    public AlertSupervisionService(
            AlerteRepository alerteRepository,
            AlertMapper alertMapper,
            CurrentUserService currentUserService,
            AuditLogService auditLogService
    ) {
        this.alerteRepository = alerteRepository;
        this.alertMapper = alertMapper;
        this.currentUserService = currentUserService;
        this.auditLogService = auditLogService;
    }

    @Transactional(readOnly = true)
    public PageResponse<AlertListItemResponse> listAlerts(
            AlertStatus statut,
            AlertType typeAlerte,
            int page,
            int size
    ) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(MIN_PAGE_SIZE, size), MAX_PAGE_SIZE);
        Pageable pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, DEFAULT_SORT_FIELD));
        Page<AlertListItemResponse> mappedPage = alerteRepository
                .findAllFiltered(statut, typeAlerte, pageable)
                .map(alertMapper::toListItem);
        return PageResponse.from(mappedPage);
    }

    @Transactional(readOnly = true)
    public AlertDetailResponse getAlertDetail(Long alertId) {
        Alerte alerte = loadDetailedAlert(alertId);
        return alertMapper.toDetail(alerte);
    }

    @Transactional
    public AlertDetailResponse startReview(Long alertId, Authentication authentication) {
        Alerte alerte = loadDetailedAlert(alertId);
        alerte.startReview();

        Utilisateur user = currentUserService.resolveOrCreate(authentication);
        auditLogService.record(
                user.getId(),
                AuditAction.ALERT_REVIEW_STARTED,
                AUDIT_TARGET_PREFIX + alertId,
                REVIEW_AUDIT_DETAILS
        );

        Alerte saved = alerteRepository.save(alerte);
        return alertMapper.toDetail(saved);
    }

    @Transactional
    public AlertDetailResponse decide(Long alertId, AlertDecisionRequest request, Authentication authentication) {
        Alerte alerte = loadDetailedAlert(alertId);
        Utilisateur user = currentUserService.resolveOrCreate(authentication);

        alerte.applyDecision(request.decision(), request.motif(), user.getId(), Instant.now());

        AuditAction action = request.decision() == AlertDecision.CONFIRMED
                ? AuditAction.ALERT_CONFIRMED
                : AuditAction.ALERT_DISMISSED;
        auditLogService.record(
                user.getId(),
                action,
                AUDIT_TARGET_PREFIX + alertId,
                request.motif().trim()
        );

        Alerte saved = alerteRepository.save(alerte);
        return alertMapper.toDetail(saved);
    }

    private Alerte loadDetailedAlert(Long alertId) {
        return alerteRepository.findDetailedById(alertId)
                .orElseThrow(() -> new AlertNotFoundException(alertId));
    }
}
