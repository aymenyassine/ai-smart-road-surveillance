package com.smartroad.service;

import com.smartroad.domain.SimulationRun;
import com.smartroad.domain.SimulationState;
import com.smartroad.dto.PageResponse;
import com.smartroad.dto.SimulationRunResponse;
import com.smartroad.dto.SimulationStartRequest;
import com.smartroad.dto.SimulationVehiclesResponse;
import com.smartroad.exception.InvalidSimulationStateException;
import com.smartroad.mapper.SimulationMapper;
import com.smartroad.repository.SimulationRunRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.concurrent.locks.ReentrantLock;

@Service
public class SimulationService {

    private static final int MIN_PAGE_SIZE = 1;
    private static final int MAX_PAGE_SIZE = 100;
    private static final long SUMO_CLEANUP_TIMEOUT_MILLIS = 300_000;
    private static final long SUMO_CLEANUP_RETRY_DELAY_MILLIS = 1_000;
    private static final List<SimulationState> ACTIVE_STATES = List.of(
            SimulationState.RUNNING,
            SimulationState.PAUSED
    );

    private final SimulationRunRepository simulationRunRepository;
    private final SimulationMapper simulationMapper;
    private final SumoServiceClient sumoServiceClient;
    private final GodotProcessService godotProcessService;
    private final CameraService cameraService;
    private final SimulationRunPersistenceService runPersistenceService;
    private final ReentrantLock startLock = new ReentrantLock();

    public SimulationService(
            SimulationRunRepository simulationRunRepository,
            SimulationMapper simulationMapper,
            SumoServiceClient sumoServiceClient,
            GodotProcessService godotProcessService,
            CameraService cameraService,
            SimulationRunPersistenceService runPersistenceService
    ) {
        this.simulationRunRepository = simulationRunRepository;
        this.simulationMapper = simulationMapper;
        this.sumoServiceClient = sumoServiceClient;
        this.godotProcessService = godotProcessService;
        this.cameraService = cameraService;
        this.runPersistenceService = runPersistenceService;
    }

    @Transactional(readOnly = true)
    public SimulationRunResponse getCurrentRun() {
        return simulationRunRepository.findFirstByOrderByStartedAtDesc()
                .map(simulationMapper::toResponse)
                .orElseGet(() -> new SimulationRunResponse(null, null, SimulationState.STOPPED, null, null, null));
    }

    @Transactional(readOnly = true)
    public PageResponse<SimulationRunResponse> listRuns(int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(MIN_PAGE_SIZE, size), MAX_PAGE_SIZE);
        Pageable pageable = PageRequest.of(safePage, safeSize);
        Page<SimulationRunResponse> mappedPage = simulationRunRepository
                .findAllByOrderByStartedAtDesc(pageable)
                .map(simulationMapper::toResponse);
        return PageResponse.from(mappedPage);
    }

    public SimulationVehiclesResponse getLiveVehicles() {
        return sumoServiceClient.vehicles();
    }

    public SimulationRunResponse start(SimulationStartRequest request, Authentication authentication) {
        if (!startLock.tryLock()) {
            throw new InvalidSimulationStateException("Un démarrage de simulation est déjà en cours");
        }
        try {
            return startLocked(request, authentication);
        } finally {
            startLock.unlock();
        }
    }

    private SimulationRunResponse startLocked(SimulationStartRequest request, Authentication authentication) {
        simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES)
                .ifPresent(active -> {
                    throw new InvalidSimulationStateException(
                            "Une simulation est déjà active (#" + active.getId() + ", état " + active.getEtat() + ")"
                    );
                });

        boolean sumoPrepareAttempted = false;
        boolean sumoPrepareCompleted = false;
        boolean godotStarted = false;
        try {
            validateCameraRadius(request);
            request.cameras().forEach(cameraService::upsertForSimulation);
            sumoPrepareAttempted = true;
            sumoServiceClient.prepare(request);
            sumoPrepareCompleted = true;
            sumoServiceClient.start();
            awaitSumoReady();
            if (godotProcessService != null) {
                godotProcessService.start("maarif-custom");
                godotStarted = true;
            }
            return runPersistenceService.saveStarted(request, authentication);
        } catch (RuntimeException exception) {
            if (godotStarted && godotProcessService != null) {
                try { godotProcessService.stop(); } catch (RuntimeException compensation) { exception.addSuppressed(compensation); }
            }
            boolean explicitPrepareRejection = sumoPrepareAttempted
                    && !sumoPrepareCompleted
                    && exception instanceof IllegalArgumentException;
            if (sumoPrepareAttempted && !explicitPrepareRejection) {
                stopSumoAfterPrepareAttempt(exception);
            }
            throw exception;
        }
    }

    private void stopSumoAfterPrepareAttempt(RuntimeException failure) {
        long deadline = System.nanoTime() + SUMO_CLEANUP_TIMEOUT_MILLIS * 1_000_000;
        while (System.nanoTime() < deadline) {
            try {
                if ("PREPARING".equals(sumoServiceClient.status().status())) {
                    if (!waitBeforeSumoCleanupRetry(failure)) {
                        break;
                    }
                    continue;
                }
                sumoServiceClient.stop();
                return;
            } catch (RuntimeException compensation) {
                failure.addSuppressed(compensation);
                if (!waitBeforeSumoCleanupRetry(failure)) {
                    break;
                }
            }
        }
        try {
            sumoServiceClient.stop();
        } catch (RuntimeException compensation) {
            failure.addSuppressed(compensation);
        }
    }

    private boolean waitBeforeSumoCleanupRetry(RuntimeException failure) {
        try {
            Thread.sleep(SUMO_CLEANUP_RETRY_DELAY_MILLIS);
            return true;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            failure.addSuppressed(exception);
            return false;
        }
    }

    private void validateCameraRadius(SimulationStartRequest request) {
        double radiusMeters = request.radiusMeters();
        for (var camera : request.cameras()) {
            double latDistance = Math.toRadians(camera.latitude() - request.latitude());
            double lonDistance = Math.toRadians(camera.longitude() - request.longitude());
            double centerLat = Math.toRadians(request.latitude());
            double haversine = Math.sin(latDistance / 2) * Math.sin(latDistance / 2)
                    + Math.cos(centerLat) * Math.cos(Math.toRadians(camera.latitude()))
                    * Math.sin(lonDistance / 2) * Math.sin(lonDistance / 2);
            double distance = 6_371_000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
            if (distance > radiusMeters) {
                throw new IllegalArgumentException("La caméra " + camera.id() + " doit être placée dans le rayon sélectionné");
            }
        }
    }

    public SimulationRunResponse pause(Authentication authentication) {
        sumoServiceClient.pause();
        try {
            return runPersistenceService.pause(authentication);
        } catch (RuntimeException exception) {
            try { sumoServiceClient.resume(); } catch (RuntimeException compensation) { exception.addSuppressed(compensation); }
            throw exception;
        }
    }

    public SimulationRunResponse resume(Authentication authentication) {
        sumoServiceClient.resume();
        try {
            return runPersistenceService.resume(authentication);
        } catch (RuntimeException exception) {
            try { sumoServiceClient.pause(); } catch (RuntimeException compensation) { exception.addSuppressed(compensation); }
            throw exception;
        }
    }

    public SimulationRunResponse stop(Authentication authentication) {
        SimulationRunResponse stopped = runPersistenceService.stop(authentication);
        RuntimeException failure = null;
        try { if (godotProcessService != null) godotProcessService.stop(); }
        catch (RuntimeException exception) { failure = exception; }
        try { sumoServiceClient.stop(); }
        catch (RuntimeException exception) {
            if (failure == null) failure = exception; else failure.addSuppressed(exception);
        }
        if (failure != null) throw new IllegalStateException("Simulation run stopped in backend, but a simulator could not be stopped cleanly", failure);
        return stopped;
    }

    private void awaitSumoReady() {
        long deadline = System.nanoTime() + java.time.Duration.ofSeconds(15).toNanos();
        while (System.nanoTime() < deadline) {
            SumoServiceClient.SumoStatusResponse status = sumoServiceClient.status();
            if ("RUNNING".equals(status.status()) && status.error() == null) return;
            if (status.error() != null) throw new IllegalStateException("SUMO failed: " + status.error());
            try {
                Thread.sleep(200);
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("Waiting for SUMO was interrupted", exception);
            }
        }
        throw new IllegalStateException("SUMO did not become ready within 15 seconds");
    }

}
