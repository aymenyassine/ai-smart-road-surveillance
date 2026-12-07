package com.smartroad.domain;

import com.smartroad.exception.InvalidSimulationStateException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "simulation_runs")
public class SimulationRun {

    public static final int MAX_SCENARIO_LENGTH = 100;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "scenario", nullable = false, length = MAX_SCENARIO_LENGTH)
    private String scenario;

    @Enumerated(EnumType.STRING)
    @Column(name = "etat", nullable = false, length = 24)
    private SimulationState etat = SimulationState.RUNNING;

    @Column(name = "started_by")
    private Long startedBy;

    @Column(name = "started_at", nullable = false, updatable = false)
    private Instant startedAt;

    @Column(name = "stopped_at")
    private Instant stoppedAt;

    protected SimulationRun() {
    }

    public SimulationRun(String scenario, Long startedBy) {
        if (scenario == null || scenario.isBlank()) {
            throw new IllegalArgumentException("Le scénario de simulation est obligatoire");
        }
        String normalizedScenario = scenario.trim();
        if (normalizedScenario.length() > MAX_SCENARIO_LENGTH) {
            throw new IllegalArgumentException(
                    "Le scénario de simulation ne doit pas dépasser " + MAX_SCENARIO_LENGTH + " caractères"
            );
        }
        this.scenario = normalizedScenario;
        this.etat = SimulationState.RUNNING;
        this.startedBy = startedBy;
        this.startedAt = Instant.now();
    }

    @PrePersist
    void onCreate() {
        if (this.etat == null) {
            this.etat = SimulationState.RUNNING;
        }
        if (this.startedAt == null) {
            this.startedAt = Instant.now();
        }
    }

    public void pause() {
        if (this.etat != SimulationState.RUNNING) {
            throw new InvalidSimulationStateException(this.id, this.etat, SimulationState.PAUSED);
        }
        this.etat = SimulationState.PAUSED;
    }

    public void resume() {
        if (this.etat != SimulationState.PAUSED) {
            throw new InvalidSimulationStateException(this.id, this.etat, SimulationState.RUNNING);
        }
        this.etat = SimulationState.RUNNING;
    }

    public void stop(Instant stoppedAt) {
        if (this.etat != SimulationState.RUNNING && this.etat != SimulationState.PAUSED) {
            throw new InvalidSimulationStateException(this.id, this.etat, SimulationState.STOPPED);
        }
        this.etat = SimulationState.STOPPED;
        this.stoppedAt = stoppedAt != null ? stoppedAt : Instant.now();
    }

    public Long getId() {
        return id;
    }

    public String getScenario() {
        return scenario;
    }

    public SimulationState getEtat() {
        return etat;
    }

    public Long getStartedBy() {
        return startedBy;
    }

    public Instant getStartedAt() {
        return startedAt;
    }

    public Instant getStoppedAt() {
        return stoppedAt;
    }
}
