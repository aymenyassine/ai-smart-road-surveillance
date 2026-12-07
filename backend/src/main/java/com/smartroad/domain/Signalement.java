package com.smartroad.domain;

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
@Table(name = "signalements")
public class Signalement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "matricule", nullable = false, length = 32)
    private String matricule;

    @Column(name = "marque", length = 64)
    private String marque;

    @Column(name = "modele", length = 64)
    private String modele;

    @Column(name = "couleur", length = 32)
    private String couleur;

    @Column(name = "categorie", length = 32)
    private String categorie;

    @Column(name = "motif", nullable = false, columnDefinition = "TEXT")
    private String motif;

    @Enumerated(EnumType.STRING)
    @Column(name = "statut", nullable = false, length = 16)
    private SignalementStatus statut = SignalementStatus.ACTIF;

    @Column(name = "photo_ref_key", length = 255)
    private String photoRefKey;

    @Column(name = "created_by")
    private Long createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "closed_at")
    private Instant closedAt;

    protected Signalement() {
    }

    public Signalement(String matricule, String motif, SignalementStatus statut) {
        this.matricule = matricule;
        this.motif = motif;
        this.statut = statut != null ? statut : SignalementStatus.ACTIF;
    }

    @PrePersist
    void onCreate() {
        if (this.statut == null) {
            this.statut = SignalementStatus.ACTIF;
        }
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }

    public Long getId() {
        return id;
    }

    public String getMatricule() {
        return matricule;
    }

    public String getMarque() {
        return marque;
    }

    public String getModele() {
        return modele;
    }

    public String getCouleur() {
        return couleur;
    }

    public String getCategorie() {
        return categorie;
    }

    public String getMotif() {
        return motif;
    }

    public SignalementStatus getStatut() {
        return statut;
    }

    public String getPhotoRefKey() {
        return photoRefKey;
    }

    public Long getCreatedBy() {
        return createdBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getClosedAt() {
        return closedAt;
    }
}
