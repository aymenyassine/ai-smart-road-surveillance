package com.smartroad.repository;

import com.smartroad.domain.Alerte;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface AlerteRepository extends JpaRepository<Alerte, Long> {

    Optional<Alerte> findFirstByDetectionId(Long detectionId);
}
