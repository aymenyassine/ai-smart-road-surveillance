package com.smartroad.repository;

import com.smartroad.domain.Detection;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface DetectionRepository extends JpaRepository<Detection, Long> {

    Optional<Detection> findByEventId(String eventId);
}
