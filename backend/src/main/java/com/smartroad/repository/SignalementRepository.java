package com.smartroad.repository;

import com.smartroad.domain.Signalement;
import com.smartroad.domain.SignalementStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface SignalementRepository extends JpaRepository<Signalement, Long> {

    Optional<Signalement> findFirstByMatriculeAndStatutOrderByCreatedAtDesc(
            String matricule,
            SignalementStatus statut
    );
}
