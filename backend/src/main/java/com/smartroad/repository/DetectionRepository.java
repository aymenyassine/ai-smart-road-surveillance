package com.smartroad.repository;

import com.smartroad.domain.Detection;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface DetectionRepository extends JpaRepository<Detection, Long> {

    Optional<Detection> findByEventId(String eventId);

    @EntityGraph(attributePaths = {"camera"})
    @Query("""
            SELECT d FROM Detection d
            WHERE (CAST(:matricule AS string) IS NULL
                   OR UPPER(d.matriculeLu) LIKE CONCAT('%', UPPER(CAST(:matricule AS string)), '%'))
              AND (CAST(:cameraId AS string) IS NULL OR d.camera.id = :cameraId)
              AND (CAST(:from AS Instant) IS NULL OR d.capturedAt >= :from)
              AND (CAST(:to AS Instant) IS NULL OR d.capturedAt <= :to)
            """)
    Page<Detection> findAllFiltered(
            @Param("matricule") String matricule,
            @Param("cameraId") String cameraId,
            @Param("from") Instant from,
            @Param("to") Instant to,
            Pageable pageable
    );
}
