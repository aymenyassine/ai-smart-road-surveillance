package com.smartroad.domain;

import com.smartroad.exception.SignalementAlreadyClosedException;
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

    public static final int MAX_MATRICULE_LENGTH = 32;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "matricule", nullable = false, length = MAX_MATRICULE_LENGTH)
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

    public Signalement(
            String matricule,
            String marque,
            String modele,
            String couleur,
            String categorie,
            String motif,
            String photoRefKey,
            Long createdBy
    ) {
        this.matricule = requireValidMatricule(matricule);
        this.marque = normalizeOptionalText(marque);
        this.modele = normalizeOptionalText(modele);
        this.couleur = normalizeOptionalText(couleur);
        this.categorie = normalizeOptionalText(categorie);
        this.motif = requireNonBlankMotif(motif);
        this.statut = SignalementStatus.ACTIF;
        this.photoRefKey = normalizeOptionalText(photoRefKey);
        this.createdBy = createdBy;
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

    public void updateDetails(
            String matricule,
            String marque,
            String modele,
            String couleur,
            String categorie,
            String motif,
            String photoRefKey
    ) {
        if (this.statut == SignalementStatus.CLOS) {
            throw new SignalementAlreadyClosedException(this.id);
        }
        String validatedMatricule = requireValidMatricule(matricule);
        String validatedMotif = requireNonBlankMotif(motif);
        this.matricule = validatedMatricule;
        this.marque = normalizeOptionalText(marque);
        this.modele = normalizeOptionalText(modele);
        this.couleur = normalizeOptionalText(couleur);
        this.categorie = normalizeOptionalText(categorie);
        this.motif = validatedMotif;
        this.photoRefKey = normalizeOptionalText(photoRefKey);
    }

    public void close(Instant closedAt) {
        if (this.statut == SignalementStatus.CLOS) {
            throw new SignalementAlreadyClosedException(this.id);
        }
        this.statut = SignalementStatus.CLOS;
        this.closedAt = closedAt != null ? closedAt : Instant.now();
    }

    private static String normalizeOptionalText(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static String requireValidMatricule(String value) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException("Le matricule est obligatoire");
        }
        String trimmed = value.trim();
        if (trimmed.length() > MAX_MATRICULE_LENGTH) {
            throw new IllegalArgumentException(
                    "Le matricule ne peut pas dépasser " + MAX_MATRICULE_LENGTH + " caractères"
            );
        }
        return trimmed;
    }

    private static String requireNonBlankMotif(String value) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException("Le motif est obligatoire");
        }
        return value.trim();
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
