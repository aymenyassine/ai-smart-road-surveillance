package com.smartroad.repository;

import com.smartroad.domain.SimulationRun;
import com.smartroad.domain.SimulationState;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface SimulationRunRepository extends JpaRepository<SimulationRun, Long> {

    Optional<SimulationRun> findFirstByOrderByStartedAtDesc();

    Optional<SimulationRun> findFirstByEtatInOrderByStartedAtDesc(List<SimulationState> etats);

    Page<SimulationRun> findAllByOrderByStartedAtDesc(Pageable pageable);
}
