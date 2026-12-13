package com.smartroad.service;

import com.smartroad.domain.AuditAction;
import com.smartroad.domain.SimulationRun;
import com.smartroad.domain.SimulationState;
import com.smartroad.domain.Utilisateur;
import com.smartroad.dto.PageResponse;
import com.smartroad.dto.SimulationRunResponse;
import com.smartroad.dto.SimulationStartRequest;
import com.smartroad.exception.InvalidSimulationStateException;
import com.smartroad.mapper.SimulationMapper;
import com.smartroad.repository.SimulationRunRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

@Service
public class SimulationService {

    private static final int MIN_PAGE_SIZE = 1;
    private static final int MAX_PAGE_SIZE = 100;
    private static final String AUDIT_TARGET_PREFIX = "SIMULATION:";
    private static final List<SimulationState> ACTIVE_STATES = List.of(
            SimulationState.RUNNING,
            SimulationState.PAUSED
    );

    private final SimulationRunRepository simulationRunRepository;
    private final SimulationMapper simulationMapper;
    private final CurrentUserService currentUserService;
    private final AuditLogService auditLogService;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private GodotProcessService godotProcessService;

    public SimulationService(
            SimulationRunRepository simulationRunRepository,
            SimulationMapper simulationMapper,
            CurrentUserService currentUserService,
            AuditLogService auditLogService
    ) {
        this.simulationRunRepository = simulationRunRepository;
        this.simulationMapper = simulationMapper;
        this.currentUserService = currentUserService;
        this.auditLogService = auditLogService;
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

    @Transactional
    public SimulationRunResponse start(SimulationStartRequest request, Authentication authentication) {
        simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES)
                .ifPresent(active -> {
                    throw new InvalidSimulationStateException(
                            "Une simulation est déjà active (#" + active.getId() + ", état " + active.getEtat() + ")"
                    );
                });

        if (godotProcessService != null) godotProcessService.start(request.scenario());
        Utilisateur user = currentUserService.resolveOrCreate(authentication);
        SimulationRun saved = simulationRunRepository.save(new SimulationRun(request.scenario(), user.getId()));
        auditLogService.record(
                user.getId(),
                AuditAction.SIMULATION_STARTED,
                AUDIT_TARGET_PREFIX + saved.getId(),
                "Démarrage du scénario : " + saved.getScenario()
        );
        return simulationMapper.toResponse(saved);
    }

    @Transactional
    public SimulationRunResponse pause(Authentication authentication) {
        SimulationRun run = loadActiveRun("Aucune simulation active à mettre en pause");
        run.pause();
        return persistAndAudit(run, authentication, AuditAction.SIMULATION_PAUSED, "Mise en pause de la simulation");
    }

    @Transactional
    public SimulationRunResponse resume(Authentication authentication) {
        SimulationRun run = loadActiveRun("Aucune simulation active à reprendre");
        run.resume();
        return persistAndAudit(run, authentication, AuditAction.SIMULATION_RESUMED, "Reprise de la simulation");
    }

    @Transactional
    public SimulationRunResponse stop(Authentication authentication) {
        SimulationRun run = loadActiveRun("Aucune simulation active à arrêter");
        run.stop(Instant.now());
        if (godotProcessService != null) godotProcessService.stop();
        return persistAndAudit(run, authentication, AuditAction.SIMULATION_STOPPED, "Arrêt de la simulation");
    }

    private SimulationRun loadActiveRun(String notFoundMessage) {
        return simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES)
                .orElseThrow(() -> new InvalidSimulationStateException(notFoundMessage));
    }

    private SimulationRunResponse persistAndAudit(
            SimulationRun run,
            Authentication authentication,
            AuditAction action,
            String details
    ) {
        Utilisateur user = currentUserService.resolveOrCreate(authentication);
        SimulationRun saved = simulationRunRepository.save(run);
        auditLogService.record(user.getId(), action, AUDIT_TARGET_PREFIX + saved.getId(), details);
        return simulationMapper.toResponse(saved);
    }
}
