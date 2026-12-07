package com.smartroad.repository;

import com.smartroad.domain.Camera;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface CameraRepository extends JpaRepository<Camera, String> {

    List<Camera> findByActiveTrueOrderByIdAsc();

    List<Camera> findAllByOrderByIdAsc();
}
