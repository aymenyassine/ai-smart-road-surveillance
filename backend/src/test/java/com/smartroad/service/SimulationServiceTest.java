package com.smartroad.service;

import com.smartroad.domain.SimulationRun;
import com.smartroad.domain.SimulationState;
import com.smartroad.dto.PageResponse;
import com.smartroad.dto.SimulationCameraRequest;
import com.smartroad.dto.SimulationRunResponse;
import com.smartroad.dto.SimulationStartRequest;
import com.smartroad.exception.InvalidSimulationStateException;
import com.smartroad.mapper.SimulationMapper;
import com.smartroad.repository.SimulationRunRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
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
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.doThrow;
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
    private SumoServiceClient sumoServiceClient;

    @Mock
    private GodotProcessService godotProcessService;

    @Mock
    private CameraService cameraService;

    @Mock
    private SimulationRunPersistenceService runPersistenceService;

    private SimulationService simulationService;

    @BeforeEach
    void setUp() {
        simulationService = new SimulationService(
                simulationRunRepository,
                new SimulationMapper(),
                sumoServiceClient,
                godotProcessService,
                cameraService,
                runPersistenceService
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
        SimulationRun latest = buildRun(31L, "OSM 35.75950, -5.83400 · 500m · 5 véhicules", SimulationState.RUNNING);
        when(simulationRunRepository.findFirstByOrderByStartedAtDesc()).thenReturn(Optional.of(latest));

        SimulationRunResponse response = simulationService.getCurrentRun();

        assertThat(response.id()).isEqualTo(31L);
        assertThat(response.scenario()).isEqualTo("OSM 35.75950, -5.83400 · 500m · 5 véhicules");
        assertThat(response.etat()).isEqualTo(SimulationState.RUNNING);
        assertThat(response.startedAt()).isEqualTo(STARTED_AT);
    }

    @Test
    void listRunsReturnsPaginatedRunsAndClampsPageAndSize() {
        SimulationRun run = buildRun(41L, "OSM scenario", SimulationState.STOPPED);
        Page<SimulationRun> page = new PageImpl<>(List.of(run));
        when(simulationRunRepository.findAllByOrderByStartedAtDesc(any(Pageable.class))).thenReturn(page);

        PageResponse<SimulationRunResponse> response = simulationService.listRuns(-2, 250);

        assertThat(response.content()).hasSize(1);
        assertThat(response.content().get(0).id()).isEqualTo(41L);
        assertThat(response.totalElements()).isEqualTo(1);

        org.mockito.ArgumentCaptor<Pageable> pageableCaptor = org.mockito.ArgumentCaptor.forClass(Pageable.class);
        verify(simulationRunRepository).findAllByOrderByStartedAtDesc(pageableCaptor.capture());
        assertThat(pageableCaptor.getValue().getPageNumber()).isZero();
        assertThat(pageableCaptor.getValue().getPageSize()).isEqualTo(100);
    }

    @Test
    void startPreparesCamerasThenStartsSumoAndGodotBeforePersistingRun() {
        Authentication authentication = mock(Authentication.class);
        SimulationStartRequest request = validStartRequest();
        SimulationRunResponse persisted = response(77L, "OSM 33.58600, -7.63500 · 500m · 5 véhicules", SimulationState.RUNNING);
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.empty());
        when(sumoServiceClient.status()).thenReturn(
                new SumoServiceClient.SumoStatusResponse("RUNNING", null, 5, 1)
        );
        when(runPersistenceService.saveStarted(request, authentication)).thenReturn(persisted);

        SimulationRunResponse result = simulationService.start(request, authentication);

        assertThat(result).isEqualTo(persisted);
        InOrder orchestration = inOrder(cameraService, sumoServiceClient, godotProcessService, runPersistenceService);
        orchestration.verify(cameraService).upsertForSimulation(request.cameras().get(0));
        orchestration.verify(sumoServiceClient).prepare(request);
        orchestration.verify(sumoServiceClient).start();
        orchestration.verify(sumoServiceClient).status();
        orchestration.verify(godotProcessService).start("maarif-custom");
        orchestration.verify(runPersistenceService).saveStarted(request, authentication);
    }

    @Test
    void concurrentStartIsRejectedWithoutStoppingTheFirstPreparation() throws Exception {
        Authentication authentication = mock(Authentication.class);
        SimulationStartRequest request = validStartRequest();
        SimulationRunResponse persisted = response(78L, "OSM scenario", SimulationState.RUNNING);
        CountDownLatch prepareEntered = new CountDownLatch(1);
        CountDownLatch releasePrepare = new CountDownLatch(1);
        ExecutorService executor = Executors.newSingleThreadExecutor();
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.empty());
        when(sumoServiceClient.status()).thenReturn(
                new SumoServiceClient.SumoStatusResponse("RUNNING", null, 5, 1)
        );
        when(runPersistenceService.saveStarted(request, authentication)).thenReturn(persisted);
        org.mockito.Mockito.doAnswer(invocation -> {
            prepareEntered.countDown();
            if (!releasePrepare.await(5, TimeUnit.SECONDS)) {
                throw new IllegalStateException("test did not release SUMO prepare");
            }
            return new SumoServiceClient.SumoStatusResponse("PREPARED", null, 5, 1);
        }).when(sumoServiceClient).prepare(request);

        try {
            Future<SimulationRunResponse> firstStart = executor.submit(
                    () -> simulationService.start(request, authentication)
            );
            assertThat(prepareEntered.await(2, TimeUnit.SECONDS)).isTrue();

            assertThatThrownBy(() -> simulationService.start(request, authentication))
                    .isInstanceOf(InvalidSimulationStateException.class)
                    .hasMessageContaining("déjà en cours");

            releasePrepare.countDown();
            assertThat(firstStart.get(2, TimeUnit.SECONDS)).isEqualTo(persisted);
            verify(simulationRunRepository).findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES);
            verify(cameraService).upsertForSimulation(request.cameras().get(0));
            verify(sumoServiceClient).prepare(request);
            verify(sumoServiceClient, never()).stop();
        } finally {
            releasePrepare.countDown();
            executor.shutdownNow();
        }
    }

    @Test
    void startRejectsSecondRunBeforeAnySimulatorOrCameraSideEffect() {
        Authentication authentication = mock(Authentication.class);
        SimulationRun active = buildRun(55L, "Current run", SimulationState.RUNNING);
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.of(active));

        assertThatThrownBy(() -> simulationService.start(validStartRequest(), authentication))
                .isInstanceOf(InvalidSimulationStateException.class)
                .hasMessageContaining("#55");

        verifyNoInteractions(cameraService, sumoServiceClient, godotProcessService, runPersistenceService);
    }

    @Test
    void startRejectsCameraOutsideSelectedRadiusBeforeAnySideEffect() {
        Authentication authentication = mock(Authentication.class);
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.empty());
        SimulationStartRequest request = new SimulationStartRequest(
                33.586,
                -7.635,
                250,
                5,
                List.of(new SimulationCameraRequest("far-camera", 33.600, -7.635, 6.0, 0.0, -20.0, 70.0))
        );

        assertThatThrownBy(() -> simulationService.start(request, authentication))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("far-camera")
                .hasMessageContaining("rayon");

        verifyNoInteractions(cameraService, sumoServiceClient, godotProcessService, runPersistenceService);
    }

    @Test
    void startWhenSumoReportsFailureStopsSumoWithoutStartingGodotOrPersistingRun() {
        Authentication authentication = mock(Authentication.class);
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.empty());
        when(sumoServiceClient.status()).thenReturn(
                new SumoServiceClient.SumoStatusResponse("STOPPED", "network failed", 0, 0)
        );

        assertThatThrownBy(() -> simulationService.start(validStartRequest(), authentication))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("network failed");

        verify(cameraService).upsertForSimulation(validStartRequest().cameras().get(0));
        verify(sumoServiceClient).prepare(validStartRequest());
        verify(sumoServiceClient).start();
        verify(sumoServiceClient).stop();
        verifyNoInteractions(godotProcessService, runPersistenceService);
    }

    @Test
    void startWhenPrepareTimesOutWaitsForPreparationThenRetriesCompensatingStop() {
        Authentication authentication = mock(Authentication.class);
        SimulationStartRequest request = validStartRequest();
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.empty());
        doThrow(new IllegalStateException("SUMO prepare request timed out"))
                .when(sumoServiceClient).prepare(request);
        when(sumoServiceClient.status()).thenReturn(
                new SumoServiceClient.SumoStatusResponse("PREPARING", null, 5, 1),
                new SumoServiceClient.SumoStatusResponse("PREPARED", null, 5, 1),
                new SumoServiceClient.SumoStatusResponse("PREPARED", null, 5, 1)
        );
        doThrow(new IllegalStateException("temporary stop failure"))
                .doReturn(new SumoServiceClient.SumoStatusResponse("STOPPED", null, 0, 0))
                .when(sumoServiceClient).stop();

        assertThatThrownBy(() -> simulationService.start(request, authentication))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("prepare request timed out");

        verify(sumoServiceClient).prepare(request);
        verify(sumoServiceClient, times(3)).status();
        verify(sumoServiceClient, times(2)).stop();
        verifyNoInteractions(godotProcessService, runPersistenceService);
    }

    @Test
    void explicitSumoPrepareRejectionDoesNotStopAnotherPreparation() {
        Authentication authentication = mock(Authentication.class);
        SimulationStartRequest request = validStartRequest();
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.empty());
        doThrow(new IllegalArgumentException("SUMO is already preparing another run"))
                .when(sumoServiceClient).prepare(request);

        assertThatThrownBy(() -> simulationService.start(request, authentication))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("already preparing");

        verify(sumoServiceClient).prepare(request);
        verify(sumoServiceClient, never()).status();
        verify(sumoServiceClient, never()).stop();
        verifyNoInteractions(godotProcessService, runPersistenceService);
    }

    @Test
    void startWhenGodotFailsStopsStartedSumoAndDoesNotPersistRun() {
        Authentication authentication = mock(Authentication.class);
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.empty());
        when(sumoServiceClient.status()).thenReturn(
                new SumoServiceClient.SumoStatusResponse("RUNNING", null, 5, 1)
        );
        org.mockito.Mockito.doThrow(new IllegalStateException("Godot executable missing"))
                .when(godotProcessService).start("maarif-custom");

        assertThatThrownBy(() -> simulationService.start(validStartRequest(), authentication))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Godot executable missing");

        verify(sumoServiceClient).stop();
        verifyNoInteractions(runPersistenceService);
    }

    @Test
    void startWhenPersistenceFailsStopsBothStartedSimulators() {
        Authentication authentication = mock(Authentication.class);
        SimulationStartRequest request = validStartRequest();
        when(simulationRunRepository.findFirstByEtatInOrderByStartedAtDesc(ACTIVE_STATES))
                .thenReturn(Optional.empty());
        when(sumoServiceClient.status()).thenReturn(
                new SumoServiceClient.SumoStatusResponse("RUNNING", null, 5, 1)
        );
        when(runPersistenceService.saveStarted(request, authentication))
                .thenThrow(new IllegalStateException("database unavailable"));

        assertThatThrownBy(() -> simulationService.start(request, authentication))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("database unavailable");

        verify(godotProcessService).stop();
        verify(sumoServiceClient).stop();
    }

    @Test
    void pauseAndResumeDriveSumoAndPersistMatchingTransitions() {
        Authentication authentication = mock(Authentication.class);
        SimulationRunResponse paused = response(61L, "OSM scenario", SimulationState.PAUSED);
        SimulationRunResponse running = response(61L, "OSM scenario", SimulationState.RUNNING);
        when(runPersistenceService.pause(authentication)).thenReturn(paused);
        when(runPersistenceService.resume(authentication)).thenReturn(running);

        assertThat(simulationService.pause(authentication)).isEqualTo(paused);
        assertThat(simulationService.resume(authentication)).isEqualTo(running);

        InOrder sequence = inOrder(sumoServiceClient, runPersistenceService);
        sequence.verify(sumoServiceClient).pause();
        sequence.verify(runPersistenceService).pause(authentication);
        sequence.verify(sumoServiceClient).resume();
        sequence.verify(runPersistenceService).resume(authentication);
    }

    @Test
    void pauseAndResumeCompensateSumoWhenRunPersistenceRejectsTransition() {
        Authentication authentication = mock(Authentication.class);
        when(runPersistenceService.pause(authentication))
                .thenThrow(new InvalidSimulationStateException("No active run"));
        when(runPersistenceService.resume(authentication))
                .thenThrow(new InvalidSimulationStateException("No paused run"));

        assertThatThrownBy(() -> simulationService.pause(authentication))
                .isInstanceOf(InvalidSimulationStateException.class);
        assertThatThrownBy(() -> simulationService.resume(authentication))
                .isInstanceOf(InvalidSimulationStateException.class);

        InOrder compensation = inOrder(sumoServiceClient);
        compensation.verify(sumoServiceClient).pause();
        compensation.verify(sumoServiceClient, times(2)).resume();
        compensation.verify(sumoServiceClient).pause();
    }

    @Test
    void stopPersistsThenStopsBothGodotAndSumo() {
        Authentication authentication = mock(Authentication.class);
        SimulationRunResponse stopped = response(62L, "OSM scenario", SimulationState.STOPPED);
        when(runPersistenceService.stop(authentication)).thenReturn(stopped);

        assertThat(simulationService.stop(authentication)).isEqualTo(stopped);

        InOrder sequence = inOrder(runPersistenceService, godotProcessService, sumoServiceClient);
        sequence.verify(runPersistenceService).stop(authentication);
        sequence.verify(godotProcessService).stop();
        sequence.verify(sumoServiceClient).stop();
    }

    @Test
    void stopAttemptsBothProcessesAndReportsFailureIfEitherCannotStop() {
        Authentication authentication = mock(Authentication.class);
        when(runPersistenceService.stop(authentication))
                .thenReturn(response(62L, "OSM scenario", SimulationState.STOPPED));
        org.mockito.Mockito.doThrow(new IllegalStateException("Godot process stuck"))
                .when(godotProcessService).stop();

        assertThatThrownBy(() -> simulationService.stop(authentication))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("could not be stopped cleanly");

        verify(sumoServiceClient).stop();
    }

    @Test
    void getLiveVehiclesDelegatesToSumoServiceClient() {
        var expected = new com.smartroad.dto.SimulationVehiclesResponse(
                2.0,
                false,
                List.of(new com.smartroad.dto.SimulationVehicleResponse(
                        "vehicle-01", 33.5862, -7.6349, 45.0, 4.5, "PFA-001", "passenger"
                ))
        );
        when(sumoServiceClient.vehicles()).thenReturn(expected);

        assertThat(simulationService.getLiveVehicles()).isEqualTo(expected);
        verify(sumoServiceClient).vehicles();
    }

    private SimulationRun buildRun(Long id, String scenario, SimulationState state) {
        SimulationRun run = new SimulationRun(scenario, 5L);
        ReflectionTestUtils.setField(run, "id", id);
        ReflectionTestUtils.setField(run, "startedAt", STARTED_AT);
        if (state == SimulationState.PAUSED) {
            run.pause();
        } else if (state == SimulationState.STOPPED) {
            run.stop(STARTED_AT.plusSeconds(300));
        }
        return run;
    }

    private static SimulationRunResponse response(Long id, String scenario, SimulationState state) {
        return new SimulationRunResponse(id, scenario, state, 5L, STARTED_AT,
                state == SimulationState.STOPPED ? STARTED_AT.plusSeconds(300) : null);
    }

    private static SimulationStartRequest validStartRequest() {
        return new SimulationStartRequest(
                33.586,
                -7.635,
                500,
                5,
                List.of(new SimulationCameraRequest("camera-1", 33.586, -7.635, 6.0, 0.0, -20.0, 70.0))
        );
    }
}
