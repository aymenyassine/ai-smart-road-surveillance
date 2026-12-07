package com.smartroad.repository;

import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;
import com.smartroad.domain.Alerte;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface AlerteRepository extends JpaRepository<Alerte, Long> {

    Optional<Alerte> findFirstByDetectionId(Long detectionId);

    @EntityGraph(attributePaths = {"detection", "detection.camera", "signalement"})
    @Query("SELECT a FROM Alerte a WHERE (:statut IS NULL OR a.statut = :statut) AND (:typeAlerte IS NULL OR a.typeAlerte = :typeAlerte)")
    Page<Alerte> findAllFiltered(
            @Param("statut") AlertStatus statut,
            @Param("typeAlerte") AlertType typeAlerte,
            Pageable pageable
    );

    @EntityGraph(attributePaths = {"detection", "detection.camera", "signalement"})
    @Query("SELECT a FROM Alerte a WHERE a.id = :id")
    Optional<Alerte> findDetailedById(@Param("id") Long id);

    long countByStatut(AlertStatus statut);

    long countByTypeAlerte(AlertType typeAlerte);
}
