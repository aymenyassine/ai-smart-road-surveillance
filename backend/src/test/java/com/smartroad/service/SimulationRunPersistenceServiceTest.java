package com.smartroad.service;

import com.smartroad.domain.AuditAction;
import com.smartroad.domain.SimulationRun;
import com.smartroad.domain.SimulationState;
import com.smartroad.domain.Utilisateur;
import com.smartroad.dto.SimulationCameraRequest;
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
import org.springframework.security.core.Authentication;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SimulationRunPersistenceServiceTest {

    private static final Instant STARTED_AT = Instant.parse("2026-04-21T10:00:00Z");

    @Mock
    private SimulationRunRepository repository;

    @Mock
    private CurrentUserService currentUserService;

    @Mock
    private AuditLogService auditLogService;

    private SimulationRunPersistenceService service;

    @BeforeEach
    void setUp() {
        service = new SimulationRunPersistenceService(
                repository, new SimulationMapper(), currentUserService, auditLogService
        );
    }

    @Test
    void saveStartedPersistsLocationSummaryAndStartedAudit() {
        Authentication authentication = mock(Authentication.class);
        Utilisateur admin = admin(9L);
        SimulationStartRequest request = new SimulationStartRequest(
                33.586, -7.635, 500, 5,
                List.of(new SimulationCameraRequest("cam-1", 33.586, -7.635, 6.0, 0.0, -20.0, 70.0))
        );
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(admin);
        when(repository.save(any(SimulationRun.class))).thenAnswer(invocation -> {
            SimulationRun run = invocation.getArgument(0);
            ReflectionTestUtils.setField(run, "id", 77L);
            return run;
        });

        SimulationRunResponse response = service.saveStarted(request, authentication);

        assertThat(response.id()).isEqualTo(77L);
        assertThat(response.scenario()).isEqualTo("OSM 33.58600, -7.63500 · 500m · 5 véhicules");
        assertThat(response.etat()).isEqualTo(SimulationState.RUNNING);
        verify(auditLogService).record(
                eq(9L), eq(AuditAction.SIMULATION_STARTED), eq("SIMULATION:77"),
                contains("OSM 33.58600, -7.63500 · 500m · 5 véhicules")
        );
    }

    @Test
    void pauseResumeAndStopPersistTransitionsWithAudit() {
        Authentication authentication = mock(Authentication.class);
        Utilisateur admin = admin(9L);
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(admin);

        SimulationRun run = activeRun(60L);
        when(repository.findFirstByEtatInOrderByStartedAtDesc(List.of(SimulationState.RUNNING, SimulationState.PAUSED)))
                .thenReturn(Optional.of(run));
        when(repository.save(run)).thenReturn(run);

        assertThat(service.pause(authentication).etat()).isEqualTo(SimulationState.PAUSED);
        assertThat(service.resume(authentication).etat()).isEqualTo(SimulationState.RUNNING);
        SimulationRunResponse stopped = service.stop(authentication);
        assertThat(stopped.etat()).isEqualTo(SimulationState.STOPPED);
        assertThat(stopped.stoppedAt()).isNotNull();

        ArgumentCaptor<AuditAction> actionCaptor = ArgumentCaptor.forClass(AuditAction.class);
        verify(auditLogService, org.mockito.Mockito.times(3)).record(
                eq(9L), actionCaptor.capture(), eq("SIMULATION:60"), any(String.class)
        );
        assertThat(actionCaptor.getAllValues()).containsExactly(
                AuditAction.SIMULATION_PAUSED,
                AuditAction.SIMULATION_RESUMED,
                AuditAction.SIMULATION_STOPPED
        );
    }

    @Test
    void transitionsWithoutActiveRunFailAndDoNotSave() {
        Authentication authentication = mock(Authentication.class);
        when(repository.findFirstByEtatInOrderByStartedAtDesc(List.of(SimulationState.RUNNING, SimulationState.PAUSED)))
                .thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.pause(authentication)).isInstanceOf(InvalidSimulationStateException.class);
        assertThatThrownBy(() -> service.resume(authentication)).isInstanceOf(InvalidSimulationStateException.class);
        assertThatThrownBy(() -> service.stop(authentication)).isInstanceOf(InvalidSimulationStateException.class);

        verify(repository, never()).save(any(SimulationRun.class));
    }

    private static SimulationRun activeRun(Long id) {
        SimulationRun run = new SimulationRun("OSM scenario", 9L);
        ReflectionTestUtils.setField(run, "id", id);
        ReflectionTestUtils.setField(run, "startedAt", STARTED_AT);
        return run;
    }

    private static Utilisateur admin(Long id) {
        Utilisateur admin = new Utilisateur("admin", "keycloak-managed", "Admin", "SmartRoad", SmartRoadRole.ADMIN);
        ReflectionTestUtils.setField(admin, "id", id);
        return admin;
    }
}
