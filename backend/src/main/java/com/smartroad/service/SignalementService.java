package com.smartroad.service;

import com.smartroad.domain.AuditAction;
import com.smartroad.domain.Signalement;
import com.smartroad.domain.SignalementStatus;
import com.smartroad.domain.Utilisateur;
import com.smartroad.dto.PageResponse;
import com.smartroad.dto.SignalementCreateRequest;
import com.smartroad.dto.SignalementResponse;
import com.smartroad.dto.SignalementUpdateRequest;
import com.smartroad.exception.ActiveSignalementAlreadyExistsException;
import com.smartroad.exception.SignalementAlreadyClosedException;
import com.smartroad.exception.SignalementNotFoundException;
import com.smartroad.mapper.SignalementMapper;
import com.smartroad.repository.SignalementRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
public class SignalementService {

    private static final int MIN_PAGE_SIZE = 1;
    private static final int MAX_PAGE_SIZE = 100;
    private static final String DEFAULT_SORT_FIELD = "createdAt";
    private static final String AUDIT_TARGET_PREFIX = "SIGNALEMENT:";

    private final SignalementRepository signalementRepository;
    private final SignalementMapper signalementMapper;
    private final PlateNormalizer plateNormalizer;
    private final CurrentUserService currentUserService;
    private final AuditLogService auditLogService;

    public SignalementService(
            SignalementRepository signalementRepository,
            SignalementMapper signalementMapper,
            PlateNormalizer plateNormalizer,
            CurrentUserService currentUserService,
            AuditLogService auditLogService
    ) {
        this.signalementRepository = signalementRepository;
        this.signalementMapper = signalementMapper;
        this.plateNormalizer = plateNormalizer;
        this.currentUserService = currentUserService;
        this.auditLogService = auditLogService;
    }

    @Transactional(readOnly = true)
    public PageResponse<SignalementResponse> listSignalements(
            SignalementStatus statut,
            String matricule,
            int page,
            int size
    ) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(MIN_PAGE_SIZE, size), MAX_PAGE_SIZE);
        String normalizedMatricule = normalizeSearchMatricule(matricule);
        Pageable pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, DEFAULT_SORT_FIELD));
        Page<SignalementResponse> mappedPage = signalementRepository
                .findAllFiltered(statut, normalizedMatricule, pageable)
                .map(signalementMapper::toResponse);
        return PageResponse.from(mappedPage);
    }

    @Transactional(readOnly = true)
    public SignalementResponse getSignalement(Long signalementId) {
        return signalementMapper.toResponse(loadSignalement(signalementId));
    }

    @Transactional
    public SignalementResponse create(SignalementCreateRequest request, Authentication authentication) {
        String normalizedMatricule = normalizeRequiredMatricule(request.matricule());
        if (signalementRepository.existsByMatriculeAndStatut(normalizedMatricule, SignalementStatus.ACTIF)) {
            throw new ActiveSignalementAlreadyExistsException(normalizedMatricule);
        }

        Utilisateur user = currentUserService.resolveOrCreate(authentication);
        Signalement signalement = new Signalement(
                normalizedMatricule,
                request.marque(),
                request.modele(),
                request.couleur(),
                request.categorie(),
                request.motif(),
                request.photoRefKey(),
                user.getId()
        );
        Signalement saved = signalementRepository.save(signalement);
        auditLogService.record(
                user.getId(),
                AuditAction.SIGNALEMENT_CREATED,
                AUDIT_TARGET_PREFIX + saved.getId(),
                "Création signalement " + saved.getMatricule() + " — " + saved.getMotif()
        );
        return signalementMapper.toResponse(saved);
    }

    @Transactional
    public SignalementResponse update(
            Long signalementId,
            SignalementUpdateRequest request,
            Authentication authentication
    ) {
        String normalizedMatricule = normalizeRequiredMatricule(request.matricule());
        Signalement signalement = loadSignalement(signalementId);
        if (signalement.getStatut() == SignalementStatus.CLOS) {
            throw new SignalementAlreadyClosedException(signalementId);
        }
        if (signalementRepository.existsByMatriculeAndStatutAndIdNot(
                normalizedMatricule,
                SignalementStatus.ACTIF,
                signalementId
        )) {
            throw new ActiveSignalementAlreadyExistsException(normalizedMatricule);
        }

        Utilisateur user = currentUserService.resolveOrCreate(authentication);
        signalement.updateDetails(
                normalizedMatricule,
                request.marque(),
                request.modele(),
                request.couleur(),
                request.categorie(),
                request.motif(),
                request.photoRefKey()
        );
        Signalement saved = signalementRepository.save(signalement);
        auditLogService.record(
                user.getId(),
                AuditAction.SIGNALEMENT_UPDATED,
                AUDIT_TARGET_PREFIX + saved.getId(),
                "Mise à jour signalement " + saved.getMatricule() + " — " + saved.getMotif()
        );
        return signalementMapper.toResponse(saved);
    }

    @Transactional
    public SignalementResponse close(Long signalementId, Authentication authentication) {
        Signalement signalement = loadSignalement(signalementId);
        signalement.close(Instant.now());

        Utilisateur user = currentUserService.resolveOrCreate(authentication);
        Signalement saved = signalementRepository.save(signalement);
        auditLogService.record(
                user.getId(),
                AuditAction.SIGNALEMENT_CLOSED,
                AUDIT_TARGET_PREFIX + saved.getId(),
                "Clôture signalement " + saved.getMatricule()
        );
        return signalementMapper.toResponse(saved);
    }

    private Signalement loadSignalement(Long signalementId) {
        return signalementRepository.findById(signalementId)
                .orElseThrow(() -> new SignalementNotFoundException(signalementId));
    }

    private String normalizeSearchMatricule(String rawMatricule) {
        if (rawMatricule == null || rawMatricule.isBlank()) {
            return null;
        }
        String normalized = plateNormalizer.normalize(rawMatricule);
        if (normalized == null) {
            return null;
        }
        validateMatriculeLength(normalized);
        return normalized;
    }

    private String normalizeRequiredMatricule(String rawMatricule) {
        String normalized = plateNormalizer.normalize(rawMatricule);
        if (normalized == null) {
            throw new IllegalArgumentException("Le matricule est obligatoire");
        }
        validateMatriculeLength(normalized);
        return normalized;
    }

    private void validateMatriculeLength(String normalizedMatricule) {
        if (normalizedMatricule.length() > Signalement.MAX_MATRICULE_LENGTH) {
            throw new IllegalArgumentException(
                    "Le matricule ne doit pas dépasser " + Signalement.MAX_MATRICULE_LENGTH + " caractères"
            );
        }
    }
}
