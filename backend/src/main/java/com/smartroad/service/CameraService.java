package com.smartroad.service;

import com.smartroad.domain.Camera;
import com.smartroad.dto.CameraCreateRequest;
import com.smartroad.dto.CameraResponse;
import com.smartroad.dto.CameraUpdateRequest;
import com.smartroad.dto.SimulationCameraRequest;
import com.smartroad.exception.CameraAlreadyExistsException;
import com.smartroad.exception.CameraNotFoundException;
import com.smartroad.mapper.CameraMapper;
import com.smartroad.repository.CameraRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;

import java.util.List;
import java.util.Objects;

@Service
public class CameraService {

    private final CameraRepository cameraRepository;
    private final CameraMapper cameraMapper;

    public CameraService(CameraRepository cameraRepository, CameraMapper cameraMapper) {
        this.cameraRepository = cameraRepository;
        this.cameraMapper = cameraMapper;
    }

    @Transactional(readOnly = true)
    public List<CameraResponse> listCameras(boolean activeOnly) {
        List<Camera> cameras = activeOnly
                ? cameraRepository.findByActiveTrueOrderByIdAsc()
                : cameraRepository.findAllByOrderByIdAsc();
        return cameras.stream()
                .map(cameraMapper::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public CameraResponse getCamera(String cameraId) {
        return cameraMapper.toResponse(findCameraOrThrow(cameraId));
    }

    @Transactional
    public CameraResponse create(CameraCreateRequest request) {
        Objects.requireNonNull(request, "request must not be null");
        String cameraId = request.id().trim();
        if (cameraRepository.existsById(cameraId)) {
            throw new CameraAlreadyExistsException(cameraId);
        }
        Camera camera = new Camera(
                cameraId,
                request.nom(),
                request.latitude(),
                request.longitude(),
                request.hauteur(),
                request.yaw(),
                request.pitch(),
                request.fov(),
                request.active()
        );
        return cameraMapper.toResponse(cameraRepository.save(camera));
    }

    @Transactional
    public CameraResponse update(String cameraId, CameraUpdateRequest request) {
        Objects.requireNonNull(request, "request must not be null");
        Camera camera = findCameraOrThrow(cameraId);
        camera.update(
                request.nom(),
                request.latitude(),
                request.longitude(),
                request.hauteur(),
                request.yaw(),
                request.pitch(),
                request.fov(),
                request.active()
        );
        return cameraMapper.toResponse(cameraRepository.save(camera));
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public CameraResponse upsertForSimulation(SimulationCameraRequest request) {
        Objects.requireNonNull(request, "request must not be null");
        Camera camera = cameraRepository.findById(request.id()).orElseGet(() -> new Camera(
                request.id(), "Simulation " + request.id(), request.latitude(), request.longitude(),
                request.height(), request.yaw(), request.pitch(), request.fov(), Boolean.TRUE));
        if (cameraRepository.existsById(request.id())) {
            camera.update("Simulation " + request.id(), request.latitude(), request.longitude(),
                    request.height(), request.yaw(), request.pitch(), request.fov(), Boolean.TRUE);
        }
        return cameraMapper.toResponse(cameraRepository.save(camera));
    }

    private Camera findCameraOrThrow(String cameraId) {
        if (cameraId == null || cameraId.isBlank()) {
            throw new CameraNotFoundException(cameraId);
        }
        String normalizedId = cameraId.trim();
        return cameraRepository.findById(normalizedId)
                .orElseThrow(() -> new CameraNotFoundException(normalizedId));
    }
}
