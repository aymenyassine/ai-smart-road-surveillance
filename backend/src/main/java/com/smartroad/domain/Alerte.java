package com.smartroad.domain;

import com.smartroad.exception.InvalidAlertTransitionException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.Objects;

@Entity
@Table(name = "alertes")
public class Alerte {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "detection_id", nullable = false)
    private Detection detection;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "signalement_id")
    private Signalement signalement;

    @Enumerated(EnumType.STRING)
    @Column(name = "type_alerte", nullable = false, length = 32)
    private AlertType typeAlerte;

    @Enumerated(EnumType.STRING)
    @Column(name = "statut", nullable = false, length = 24)
    private AlertStatus statut = AlertStatus.NEW;

    @Column(name = "decision_motif", columnDefinition = "TEXT")
    private String decisionMotif;

    @Column(name = "decided_by")
    private Long decidedBy;

    @Column(name = "decided_at")
    private Instant decidedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected Alerte() {
    }

    public Alerte(Detection detection, Signalement signalement, AlertType typeAlerte, AlertStatus statut) {
        this.detection = detection;
        this.signalement = signalement;
        this.typeAlerte = typeAlerte;
        this.statut = statut != null ? statut : AlertStatus.NEW;
    }

    @PrePersist
    void onCreate() {
        if (this.statut == null) {
            this.statut = AlertStatus.NEW;
        }
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }

    public void startReview() {
        if (this.statut != AlertStatus.NEW) {
            throw new InvalidAlertTransitionException(this.id, this.statut, AlertStatus.UNDER_REVIEW);
        }
        this.statut = AlertStatus.UNDER_REVIEW;
    }

    public void applyDecision(AlertDecision decision, String motif, Long decidedBy, Instant decidedAt) {
        Objects.requireNonNull(decision, "decision must not be null");
        AlertStatus target = decision.toAlertStatus();
        if (this.statut != AlertStatus.NEW && this.statut != AlertStatus.UNDER_REVIEW) {
            throw new InvalidAlertTransitionException(this.id, this.statut, target);
        }
        this.statut = target;
        this.decisionMotif = normalizeMotif(motif);
        this.decidedBy = decidedBy;
        this.decidedAt = decidedAt != null ? decidedAt : Instant.now();
    }

    private static String normalizeMotif(String motif) {
        if (motif == null || motif.isBlank()) {
            return null;
        }
        return motif.trim();
    }

    public Long getId() {
        return id;
    }

    public Detection getDetection() {
        return detection;
    }

    public Signalement getSignalement() {
        return signalement;
    }

    public AlertType getTypeAlerte() {
        return typeAlerte;
    }

    public AlertStatus getStatut() {
        return statut;
    }

    public String getDecisionMotif() {
        return decisionMotif;
    }

    public Long getDecidedBy() {
        return decidedBy;
    }

    public Instant getDecidedAt() {
        return decidedAt;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
