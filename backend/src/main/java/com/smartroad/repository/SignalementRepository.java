package com.smartroad.repository;

import com.smartroad.domain.Signalement;
import com.smartroad.domain.SignalementStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface SignalementRepository extends JpaRepository<Signalement, Long> {

    Optional<Signalement> findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
            String matricule,
            SignalementStatus statut
    );

    boolean existsByMatriculeAndStatut(String matricule, SignalementStatus statut);

    boolean existsByMatriculeAndStatutAndIdNot(String matricule, SignalementStatus statut, Long id);

    @Query("""
            SELECT s FROM Signalement s
            WHERE (:statut IS NULL OR s.statut = :statut)
              AND (CAST(:matricule AS string) IS NULL
                   OR UPPER(s.matricule) LIKE CONCAT('%', UPPER(CAST(:matricule AS string)), '%'))
            """)
    Page<Signalement> findAllFiltered(
            @Param("statut") SignalementStatus statut,
            @Param("matricule") String matricule,
            Pageable pageable
    );

    long countByStatut(SignalementStatus statut);
}
