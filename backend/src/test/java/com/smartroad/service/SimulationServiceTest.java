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
import com.smartroad.security.SmartRoadRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.security.core.Authentication;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SimulationServiceTest {

    private static final List<SimulationState> ACTIVE_STATES = List.of(
            SimulationState.RUNNING,
            SimulationState.PAUSED
    );
    private static final Instant STARTED_AT = Instant.parse("2026-04-21T10:00:00Z");

    @Mock
    private SimulationRunRepository simulationRunRepository;

    @Mock
    private CurrentUserService currentUserService;

    @Mock
    private AuditLogService auditLogService;

    private SimulationService simulationService;

    @BeforeEach
    void setUp() {
        simulationService = new SimulationService(
                simulationRunRepository,
                new SimulationMapper(),
                currentUserService,
                auditLogService
        );
    }

    @Test
    void getCurrentRunWhenEmptyReturnsDefaultStoppedResponse() {
        when(simulationRunRepository.findFirstByOrderByStartedAtDesc()).thenReturn(Optional.empty());

        SimulationRunResponse response = simulationService.getCurrentRun();

        assertThat(response.id()).isNull();
        assertThat(response.scenario()).isNull();
        assertThat(response.etat()).isEqualTo(SimulationState.STOPPED);
        assertThat(response.startedBy()).isNull();
        assertThat(response.startedAt()).isNull();
        assertThat(response.stoppedAt()).isNull();
    }

    @Test
    void getCurrentRunWhenPresentReturnsMappedLatestRun() {
        SimulationRun latest = buildRun(31L, "Corridor Tanger", SimulationState.RUNNING, 5L);
        when(simulationRunRepository.findFirstByOrderByStartedAtDesc()).thenReturn(Optional.of(latest));

        SimulationRunResponse response = simulationService.getCurrentRun();

        assertThat(response.id()).isEqualTo(31L);
        assertThat(response.scenario()).isEqualTo("Corridor Tanger");
        assertThat(response.etat()).isEqualTo(SimulationState.RUNNING);
        assertThat(response.startedBy()).isEqualTo(5L);
        assertThat(response.startedAt()).isEqualTo(STARTED_AT);
    }

    @Test
    void listRunsReturnsPaginatedRunsAndClampsPageAndSize() {
        SimulationRun run = buildRun(41L, "Scenario A", SimulationState.STOPPED, 5L);
        Page<SimulationRun> page = new PageImpl<>(List.of(run));
        when(simulationRunRepository.findAllByOrderByStartedAtDesc(any(Pageable.class))).thenReturn(page);

        PageResponse<SimulationRunResponse> response = simulationService.listRuns(-2, 250);

        assertThat(response.content()).hasSize(1);
        assertThat(response.content().get(0).id()).isEqualTo(41L);
        assertThat(response.totalElements()).isEqualTo(1);

        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(simulationRunRepository).findAllByOrderByStartedAtDesc(pageableCaptor.capture());
        assertThat(pageableCaptor.getValue().getPageNumber()).isZero();
        assertThat(pageableCaptor.getValue().getPageSize()).isEqualTo(100);
    }

    @Test
    void startWhenNoActiveRunPersistsAndRecordsStartedAudit() {
        Authentication authentication = mock(Authentication.class);
        Utilisateur admin = buildAdminUser(9L);
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.empty());
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(admin);
        when(simulationRunRepository.save(any(SimulationRun.class))).thenAnswer(invocation -> {
            SimulationRun saved = invocation.getArgument(0);
            ReflectionTestUtils.setField(saved, "id", 77L);
            return saved;
        });

        SimulationRunResponse response = simulationService.start(
                new SimulationStartRequest("  Péage Bouznika  "),
                authentication
        );

        assertThat(response.id()).isEqualTo(77L);
        assertThat(response.scenario()).isEqualTo("Péage Bouznika");
        assertThat(response.etat()).isEqualTo(SimulationState.RUNNING);
        assertThat(response.startedBy()).isEqualTo(9L);
        assertThat(response.stoppedAt()).isNull();

        verify(auditLogService).record(
                eq(9L),
                eq(AuditAction.SIMULATION_STARTED),
                eq("SIMULATION:77"),
                contains("Péage Bouznika")
        );
    }

    @Test
    void startWhenActiveRunAlreadyExistsThrowsInvalidSimulationStateException() {
        Authentication authentication = mock(Authentication.class);
        SimulationRun activeRun = buildRun(55L, "En cours", SimulationState.RUNNING, 9L);
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.of(activeRun));

        assertThatThrownBy(() -> simulationService.start(new SimulationStartRequest("Nouveau"), authentication))
                .isInstanceOf(InvalidSimulationStateException.class)
                .hasMessageContaining("#55");

        verify(simulationRunRepository, never()).save(any(SimulationRun.class));
        verifyNoInteractions(currentUserService, auditLogService);
    }

    @Test
    void pauseActiveRunTransitionsToPausedAndAudits() {
        Authentication authentication = mock(Authentication.class);
        Utilisateur admin = buildAdminUser(9L);
        SimulationRun activeRun = buildRun(60L, "Scenario pause", SimulationState.RUNNING, 9L);
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.of(activeRun));
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(admin);
        when(simulationRunRepository.save(activeRun)).thenReturn(activeRun);

        SimulationRunResponse response = simulationService.pause(authentication);

        assertThat(response.id()).isEqualTo(60L);
        assertThat(response.etat()).isEqualTo(SimulationState.PAUSED);
        verify(auditLogService).record(
                eq(9L),
                eq(AuditAction.SIMULATION_PAUSED),
                eq("SIMULATION:60"),
                any(String.class)
        );
    }

    @Test
    void resumePausedRunTransitionsToRunningAndAudits() {
        Authentication authentication = mock(Authentication.class);
        Utilisateur admin = buildAdminUser(9L);
        SimulationRun pausedRun = buildRun(61L, "Scenario resume", SimulationState.PAUSED, 9L);
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.of(pausedRun));
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(admin);
        when(simulationRunRepository.save(pausedRun)).thenReturn(pausedRun);

        SimulationRunResponse response = simulationService.resume(authentication);

        assertThat(response.id()).isEqualTo(61L);
        assertThat(response.etat()).isEqualTo(SimulationState.RUNNING);
        verify(auditLogService).record(
                eq(9L),
                eq(AuditAction.SIMULATION_RESUMED),
                eq("SIMULATION:61"),
                any(String.class)
        );
    }

    @Test
    void stopActiveRunTransitionsToStoppedSetsStoppedAtAndAudits() {
        Authentication authentication = mock(Authentication.class);
        Utilisateur admin = buildAdminUser(9L);
        SimulationRun activeRun = buildRun(62L, "Scenario stop", SimulationState.RUNNING, 9L);
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.of(activeRun));
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(admin);
        when(simulationRunRepository.save(activeRun)).thenReturn(activeRun);

        SimulationRunResponse response = simulationService.stop(authentication);

        assertThat(response.id()).isEqualTo(62L);
        assertThat(response.etat()).isEqualTo(SimulationState.STOPPED);
        assertThat(response.stoppedAt()).isNotNull();
        verify(auditLogService).record(
                eq(9L),
                eq(AuditAction.SIMULATION_STOPPED),
                eq("SIMULATION:62"),
                any(String.class)
        );
    }

    @Test
    void pauseResumeAndStopWhenNoActiveRunThrowInvalidSimulationStateException() {
        Authentication authentication = mock(Authentication.class);
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.empty());

        assertThatThrownBy(() -> simulationService.pause(authentication))
                .isInstanceOf(InvalidSimulationStateException.class)
                .hasMessageContaining("pause");

        assertThatThrownBy(() -> simulationService.resume(authentication))
                .isInstanceOf(InvalidSimulationStateException.class)
                .hasMessageContaining("reprendre");

        assertThatThrownBy(() -> simulationService.stop(authentication))
                .isInstanceOf(InvalidSimulationStateException.class)
                .hasMessageContaining("arrêter");

        verify(simulationRunRepository, never()).save(any(SimulationRun.class));
        verifyNoInteractions(currentUserService, auditLogService);
    }

    private SimulationRun buildRun(Long id, String scenario, SimulationState state, Long startedBy) {
        SimulationRun run = new SimulationRun(scenario, startedBy);
        ReflectionTestUtils.setField(run, "id", id);
        ReflectionTestUtils.setField(run, "startedAt", STARTED_AT);
        if (state == SimulationState.PAUSED) {
            run.pause();
        } else if (state == SimulationState.STOPPED) {
            run.stop(STARTED_AT.plusSeconds(300));
        }
        return run;
    }

    private Utilisateur buildAdminUser(Long id) {
        Utilisateur user = new Utilisateur("admin1", "keycloak-managed", "Admin", "SmartRoad", SmartRoadRole.ADMIN);
        ReflectionTestUtils.setField(user, "id", id);
        return user;
    }
}
