package com.smartroad.service;

import com.smartroad.dto.DetectionIngestionRequest;
import com.smartroad.dto.DetectionIngestionResponse;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

@Service
public class DetectionIngestionService {

    private final DetectionPersistenceService persistenceService;

    public DetectionIngestionService(DetectionPersistenceService persistenceService) {
        this.persistenceService = persistenceService;
    }

    public DetectionIngestionResponse ingest(DetectionIngestionRequest request) {
        try {
            return persistenceService.persistNewOrReturnExisting(request);
        } catch (DataIntegrityViolationException ex) {
            return persistenceService.findExistingByEventId(request.eventId())
                    .orElseThrow(() -> ex);
        }
    }
}
