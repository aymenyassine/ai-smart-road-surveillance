package com.smartroad.service;

import com.smartroad.domain.AuditAction;
import com.smartroad.domain.SimulationRun;
import com.smartroad.domain.SimulationState;
import com.smartroad.dto.SimulationRunResponse;
import com.smartroad.dto.SimulationStartRequest;
import com.smartroad.mapper.SimulationMapper;
import com.smartroad.repository.SimulationRunRepository;
import java.util.Locale;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.util.List;

@Service
public class SimulationRunPersistenceService {
    private static final List<SimulationState> ACTIVE_STATES = List.of(SimulationState.RUNNING, SimulationState.PAUSED);
    private final SimulationRunRepository repository;
    private final SimulationMapper mapper;
    private final CurrentUserService currentUserService;
    private final AuditLogService auditLogService;

    public SimulationRunPersistenceService(SimulationRunRepository repository, SimulationMapper mapper,
            CurrentUserService currentUserService, AuditLogService auditLogService) {
        this.repository = repository;
        this.mapper = mapper;
        this.currentUserService = currentUserService;
        this.auditLogService = auditLogService;
    }

    @Transactional
    public SimulationRunResponse saveStarted(SimulationStartRequest request, Authentication authentication) {
        var user = currentUserService.resolveOrCreate(authentication);
        String scenario = String.format(Locale.ROOT, "OSM %.5f, %.5f · %dm · %d véhicules",
                request.latitude(), request.longitude(), request.radiusMeters(), request.vehicleCount());
        SimulationRun saved = repository.save(new SimulationRun(scenario, user.getId()));
        auditLogService.record(user.getId(), AuditAction.SIMULATION_STARTED,
                "SIMULATION:" + saved.getId(), "Démarrage du scénario : " + saved.getScenario());
        return mapper.toResponse(saved);
    }

    @Transactional
    public SimulationRunResponse pause(Authentication authentication) {
        var run = repository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES)
                .orElseThrow(() -> new com.smartroad.exception.InvalidSimulationStateException("Aucune simulation active à mettre en pause"));
        run.pause();
        return persistTransition(run, authentication, AuditAction.SIMULATION_PAUSED, "Mise en pause de la simulation");
    }

    @Transactional
    public SimulationRunResponse resume(Authentication authentication) {
        var run = repository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES)
                .orElseThrow(() -> new com.smartroad.exception.InvalidSimulationStateException("Aucune simulation active à reprendre"));
        run.resume();
        return persistTransition(run, authentication, AuditAction.SIMULATION_RESUMED, "Reprise de la simulation");
    }

    @Transactional
    public SimulationRunResponse stop(Authentication authentication) {
        var run = repository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES)
                .orElseThrow(() -> new com.smartroad.exception.InvalidSimulationStateException("Aucune simulation active à arrêter"));
        run.stop(Instant.now());
        return persistTransition(run, authentication, AuditAction.SIMULATION_STOPPED, "Arrêt de la simulation");
    }

    private SimulationRunResponse persistTransition(SimulationRun run, Authentication authentication,
            AuditAction action, String details) {
        var user = currentUserService.resolveOrCreate(authentication);
        var saved = repository.save(run);
        auditLogService.record(user.getId(), action, "SIMULATION:" + saved.getId(), details);
        return mapper.toResponse(saved);
    }
}
