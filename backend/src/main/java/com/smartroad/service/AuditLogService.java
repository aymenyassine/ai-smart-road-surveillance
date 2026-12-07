package com.smartroad.service;

import com.smartroad.domain.AuditAction;
import com.smartroad.domain.AuditLog;
import com.smartroad.repository.AuditLogRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuditLogService {

    private final AuditLogRepository auditLogRepository;

    public AuditLogService(AuditLogRepository auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    @Transactional
    public AuditLog record(Long userId, AuditAction action, String cible, String details) {
        return auditLogRepository.save(new AuditLog(userId, action, cible, details));
    }
}
