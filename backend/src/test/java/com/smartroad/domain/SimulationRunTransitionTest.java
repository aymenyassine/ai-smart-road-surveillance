package com.smartroad.domain;

import com.smartroad.exception.InvalidSimulationStateException;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SimulationRunTransitionTest {

    private static final Instant STOPPED_AT = Instant.parse("2026-04-21T16:00:00Z");

    @Test
    void constructorTrimsScenarioAndInitializesRunningState() {
        Instant before = Instant.now();
        SimulationRun run = new SimulationRun("  Autoroute Casablanca-Rabat  ", 7L);
        Instant after = Instant.now();

        assertThat(run.getScenario()).isEqualTo("Autoroute Casablanca-Rabat");
        assertThat(run.getEtat()).isEqualTo(SimulationState.RUNNING);
        assertThat(run.getStartedBy()).isEqualTo(7L);
        assertThat(run.getStartedAt()).isNotNull();
        assertThat(run.getStartedAt()).isBetween(before, after);
        assertThat(run.getStoppedAt()).isNull();
    }

    @Test
    void constructorRejectsNullBlankOrOversizedScenario() {
        String oversizedScenario = "S".repeat(SimulationRun.MAX_SCENARIO_LENGTH + 1);

        assertThatThrownBy(() -> new SimulationRun(null, 7L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("scénario");

        assertThatThrownBy(() -> new SimulationRun("   ", 7L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("scénario");

        assertThatThrownBy(() -> new SimulationRun(oversizedScenario, 7L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("100");
    }

    @Test
    void validTransitionRunningToPausedToRunningToStopped() {
        SimulationRun run = buildRunningRun(10L);

        run.pause();
        assertThat(run.getEtat()).isEqualTo(SimulationState.PAUSED);
        assertThat(run.getStoppedAt()).isNull();

        run.resume();
        assertThat(run.getEtat()).isEqualTo(SimulationState.RUNNING);
        assertThat(run.getStoppedAt()).isNull();

        run.stop(STOPPED_AT);
        assertThat(run.getEtat()).isEqualTo(SimulationState.STOPPED);
        assertThat(run.getStoppedAt()).isEqualTo(STOPPED_AT);
    }

    @Test
    void validTransitionRunningToStoppedWithExplicitOrNullTimestamp() {
        SimulationRun explicitRun = buildRunningRun(11L);
        explicitRun.stop(STOPPED_AT);
        assertThat(explicitRun.getEtat()).isEqualTo(SimulationState.STOPPED);
        assertThat(explicitRun.getStoppedAt()).isEqualTo(STOPPED_AT);

        SimulationRun defaultNowRun = buildRunningRun(12L);
        Instant before = Instant.now();
        defaultNowRun.stop(null);
        Instant after = Instant.now();
        assertThat(defaultNowRun.getEtat()).isEqualTo(SimulationState.STOPPED);
        assertThat(defaultNowRun.getStoppedAt()).isNotNull();
        assertThat(defaultNowRun.getStoppedAt()).isBetween(before, after);
    }

    @Test
    void validTransitionPausedToStopped() {
        SimulationRun run = buildRunningRun(13L);
        run.pause();

        run.stop(STOPPED_AT);

        assertThat(run.getEtat()).isEqualTo(SimulationState.STOPPED);
        assertThat(run.getStoppedAt()).isEqualTo(STOPPED_AT);
    }

    @Test
    void invalidTransitionPausedToPauseThrowsInvalidSimulationStateException() {
        SimulationRun run = buildRunningRun(14L);
        run.pause();

        assertThatThrownBy(run::pause)
                .isInstanceOf(InvalidSimulationStateException.class)
                .satisfies(ex -> {
                    InvalidSimulationStateException stateEx = (InvalidSimulationStateException) ex;
                    assertThat(stateEx.getRunId()).isEqualTo(14L);
                    assertThat(stateEx.getCurrentState()).isEqualTo(SimulationState.PAUSED);
                    assertThat(stateEx.getTargetState()).isEqualTo(SimulationState.PAUSED);
                });

        assertThat(run.getEtat()).isEqualTo(SimulationState.PAUSED);
    }

    @Test
    void invalidTransitionRunningToResumeThrowsInvalidSimulationStateException() {
        SimulationRun run = buildRunningRun(15L);

        assertThatThrownBy(run::resume)
                .isInstanceOf(InvalidSimulationStateException.class)
                .satisfies(ex -> {
                    InvalidSimulationStateException stateEx = (InvalidSimulationStateException) ex;
                    assertThat(stateEx.getRunId()).isEqualTo(15L);
                    assertThat(stateEx.getCurrentState()).isEqualTo(SimulationState.RUNNING);
                    assertThat(stateEx.getTargetState()).isEqualTo(SimulationState.RUNNING);
                });

        assertThat(run.getEtat()).isEqualTo(SimulationState.RUNNING);
    }

    @Test
    void invalidTransitionsFromStoppedThrowAndPreserveStoppedState() {
        SimulationRun run = buildRunningRun(16L);
        run.stop(STOPPED_AT);

        assertThatThrownBy(run::pause)
                .isInstanceOf(InvalidSimulationStateException.class)
                .satisfies(ex -> {
                    InvalidSimulationStateException stateEx = (InvalidSimulationStateException) ex;
                    assertThat(stateEx.getRunId()).isEqualTo(16L);
                    assertThat(stateEx.getCurrentState()).isEqualTo(SimulationState.STOPPED);
                    assertThat(stateEx.getTargetState()).isEqualTo(SimulationState.PAUSED);
                });

        assertThatThrownBy(run::resume)
                .isInstanceOf(InvalidSimulationStateException.class)
                .satisfies(ex -> {
                    InvalidSimulationStateException stateEx = (InvalidSimulationStateException) ex;
                    assertThat(stateEx.getRunId()).isEqualTo(16L);
                    assertThat(stateEx.getCurrentState()).isEqualTo(SimulationState.STOPPED);
                    assertThat(stateEx.getTargetState()).isEqualTo(SimulationState.RUNNING);
                });

        Instant later = STOPPED_AT.plusSeconds(600);
        assertThatThrownBy(() -> run.stop(later))
                .isInstanceOf(InvalidSimulationStateException.class)
                .satisfies(ex -> {
                    InvalidSimulationStateException stateEx = (InvalidSimulationStateException) ex;
                    assertThat(stateEx.getRunId()).isEqualTo(16L);
                    assertThat(stateEx.getCurrentState()).isEqualTo(SimulationState.STOPPED);
                    assertThat(stateEx.getTargetState()).isEqualTo(SimulationState.STOPPED);
                });

        assertThat(run.getEtat()).isEqualTo(SimulationState.STOPPED);
        assertThat(run.getStoppedAt()).isEqualTo(STOPPED_AT);
    }

    private SimulationRun buildRunningRun(Long id) {
        SimulationRun run = new SimulationRun("Trafic urbain Casablanca", 1L);
        ReflectionTestUtils.setField(run, "id", id);
        return run;
    }
}
