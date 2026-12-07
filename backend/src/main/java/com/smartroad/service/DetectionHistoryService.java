package com.smartroad.service;

import com.smartroad.domain.Signalement;
import com.smartroad.dto.DetectionHistoryItemResponse;
import com.smartroad.dto.PageResponse;
import com.smartroad.mapper.DetectionMapper;
import com.smartroad.repository.DetectionRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
public class DetectionHistoryService {

    private static final int MIN_PAGE_SIZE = 1;
    private static final int MAX_PAGE_SIZE = 100;
    private static final String DEFAULT_SORT_FIELD = "capturedAt";

    private final DetectionRepository detectionRepository;
    private final DetectionMapper detectionMapper;
    private final PlateNormalizer plateNormalizer;

    public DetectionHistoryService(
            DetectionRepository detectionRepository,
            DetectionMapper detectionMapper,
            PlateNormalizer plateNormalizer
    ) {
        this.detectionRepository = detectionRepository;
        this.detectionMapper = detectionMapper;
        this.plateNormalizer = plateNormalizer;
    }

    @Transactional(readOnly = true)
    public PageResponse<DetectionHistoryItemResponse> listDetections(
            String matricule,
            String cameraId,
            Instant from,
            Instant to,
            int page,
            int size
    ) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new IllegalArgumentException("La borne temporelle 'from' doit être antérieure ou égale à 'to'");
        }
        String normalizedMatricule = normalizeSearchMatricule(matricule);
        String normalizedCameraId = normalizeOptionalFilter(cameraId);
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(MIN_PAGE_SIZE, size), MAX_PAGE_SIZE);
        Pageable pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, DEFAULT_SORT_FIELD));
        Page<DetectionHistoryItemResponse> mappedPage = detectionRepository
                .findAllFiltered(normalizedMatricule, normalizedCameraId, from, to, pageable)
                .map(detectionMapper::toHistoryItem);
        return PageResponse.from(mappedPage);
    }

    private String normalizeSearchMatricule(String rawMatricule) {
        String normalized = plateNormalizer.normalize(rawMatricule);
        if (normalized == null) {
            return null;
        }
        if (normalized.length() > Signalement.MAX_MATRICULE_LENGTH) {
            throw new IllegalArgumentException(
                    "Le matricule ne doit pas dépasser " + Signalement.MAX_MATRICULE_LENGTH + " caractères"
            );
        }
        return normalized;
    }

    private String normalizeOptionalFilter(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
