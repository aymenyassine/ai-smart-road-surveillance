package com.smartroad.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "detections")
public class Detection {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "event_id", nullable = false, unique = true, length = 64)
    private String eventId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "camera_id")
    private Camera camera;

    @Column(name = "captured_at", nullable = false)
    private Instant capturedAt;

    @Column(name = "matricule_lu", length = 32)
    private String matriculeLu;

    @Column(name = "categorie_ia", length = 32)
    private String categorieIa;

    @Column(name = "couleur_ia", length = 32)
    private String couleurIa;

    @Column(name = "confiance_yolo")
    private Double confianceYolo;

    @Column(name = "confiance_ocr")
    private Double confianceOcr;

    @Column(name = "image_s3_key", nullable = false, length = 255)
    private String imageS3Key;

    @Column(name = "marque_ia", length = 64)
    private String marqueIa;

    @Column(name = "modele_ia", length = 64)
    private String modeleIa;

    @Column(name = "confiance_marque")
    private Double confianceMarque;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected Detection() {
    }

    public Detection(
            String eventId,
            Camera camera,
            Instant capturedAt,
            String matriculeLu,
            String categorieIa,
            String couleurIa,
            Double confianceYolo,
            Double confianceOcr,
            String imageS3Key
    ) {
        this(
                eventId,
                camera,
                capturedAt,
                matriculeLu,
                categorieIa,
                couleurIa,
                confianceYolo,
                confianceOcr,
                imageS3Key,
                null,
                null,
                null
        );
    }

    public Detection(
            String eventId,
            Camera camera,
            Instant capturedAt,
            String matriculeLu,
            String categorieIa,
            String couleurIa,
            Double confianceYolo,
            Double confianceOcr,
            String imageS3Key,
            String marqueIa,
            String modeleIa,
            Double confianceMarque
    ) {
        this.eventId = eventId;
        this.camera = camera;
        this.capturedAt = capturedAt;
        this.matriculeLu = matriculeLu;
        this.categorieIa = categorieIa;
        this.couleurIa = couleurIa;
        this.confianceYolo = confianceYolo;
        this.confianceOcr = confianceOcr;
        this.imageS3Key = imageS3Key;
        this.marqueIa = marqueIa;
        this.modeleIa = modeleIa;
        this.confianceMarque = confianceMarque;
    }

    @PrePersist
    void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }

    public Long getId() {
        return id;
    }

    public String getEventId() {
        return eventId;
    }

    public Camera getCamera() {
        return camera;
    }

    public Instant getCapturedAt() {
        return capturedAt;
    }

    public String getMatriculeLu() {
        return matriculeLu;
    }

    public String getCategorieIa() {
        return categorieIa;
    }

    public String getCouleurIa() {
        return couleurIa;
    }

    public Double getConfianceYolo() {
        return confianceYolo;
    }

    public Double getConfianceOcr() {
        return confianceOcr;
    }

    public String getImageS3Key() {
        return imageS3Key;
    }

    public String getMarqueIa() {
        return marqueIa;
    }

    public String getModeleIa() {
        return modeleIa;
    }

    public Double getConfianceMarque() {
        return confianceMarque;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
