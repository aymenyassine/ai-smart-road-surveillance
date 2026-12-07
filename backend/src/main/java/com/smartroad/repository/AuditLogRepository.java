package com.smartroad.repository;

import com.smartroad.domain.AuditLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AuditLogRepository extends JpaRepository<AuditLog, Long> {

    List<AuditLog> findByCibleOrderByCreatedAtDesc(String cible);
}
