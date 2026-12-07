package com.smartroad.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "cameras")
public class Camera {

    public static final int MAX_ID_LENGTH = 64;
    public static final int MAX_NOM_LENGTH = 100;

    private static final double DEFAULT_HAUTEUR = 6.0;
    private static final double DEFAULT_YAW = 0.0;
    private static final double DEFAULT_PITCH = -20.0;
    private static final double DEFAULT_FOV = 70.0;

    @Id
    @Column(name = "id", length = MAX_ID_LENGTH)
    private String id;

    @Column(name = "nom", nullable = false, length = MAX_NOM_LENGTH)
    private String nom;

    @Column(name = "latitude", nullable = false)
    private Double latitude;

    @Column(name = "longitude", nullable = false)
    private Double longitude;

    @Column(name = "hauteur", nullable = false)
    private Double hauteur = DEFAULT_HAUTEUR;

    @Column(name = "yaw", nullable = false)
    private Double yaw = DEFAULT_YAW;

    @Column(name = "pitch", nullable = false)
    private Double pitch = DEFAULT_PITCH;

    @Column(name = "fov", nullable = false)
    private Double fov = DEFAULT_FOV;

    @Column(name = "active", nullable = false)
    private Boolean active = Boolean.TRUE;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected Camera() {
    }

    public Camera(String id, String nom, Double latitude, Double longitude) {
        this(id, nom, latitude, longitude, null, null, null, null, null);
    }

    public Camera(
            String id,
            String nom,
            Double latitude,
            Double longitude,
            Double hauteur,
            Double yaw,
            Double pitch,
            Double fov,
            Boolean active
    ) {
        this.id = requireValidText(id, "L'identifiant caméra", MAX_ID_LENGTH);
        this.nom = requireValidText(nom, "Le nom de la caméra", MAX_NOM_LENGTH);
        this.latitude = requireCoordinate(latitude, "La latitude");
        this.longitude = requireCoordinate(longitude, "La longitude");
        this.hauteur = hauteur != null ? hauteur : DEFAULT_HAUTEUR;
        this.yaw = yaw != null ? yaw : DEFAULT_YAW;
        this.pitch = pitch != null ? pitch : DEFAULT_PITCH;
        this.fov = fov != null ? fov : DEFAULT_FOV;
        this.active = active != null ? active : Boolean.TRUE;
    }

    public void update(
            String nom,
            Double latitude,
            Double longitude,
            Double hauteur,
            Double yaw,
            Double pitch,
            Double fov,
            Boolean active
    ) {
        String validatedNom = requireValidText(nom, "Le nom de la caméra", MAX_NOM_LENGTH);
        Double validatedLatitude = requireCoordinate(latitude, "La latitude");
        Double validatedLongitude = requireCoordinate(longitude, "La longitude");

        this.nom = validatedNom;
        this.latitude = validatedLatitude;
        this.longitude = validatedLongitude;
        if (hauteur != null) {
            this.hauteur = hauteur;
        }
        if (yaw != null) {
            this.yaw = yaw;
        }
        if (pitch != null) {
            this.pitch = pitch;
        }
        if (fov != null) {
            this.fov = fov;
        }
        if (active != null) {
            this.active = active;
        }
    }

    private static String requireValidText(String value, String label, int maxLength) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(label + " est obligatoire");
        }
        String trimmed = value.trim();
        if (trimmed.length() > maxLength) {
            throw new IllegalArgumentException(label + " ne peut pas dépasser " + maxLength + " caractères");
        }
        return trimmed;
    }

    private static Double requireCoordinate(Double value, String label) {
        if (value == null) {
            throw new IllegalArgumentException(label + " est obligatoire");
        }
        return value;
    }

    @PrePersist
    void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }

    public String getId() {
        return id;
    }

    public String getNom() {
        return nom;
    }

    public Double getLatitude() {
        return latitude;
    }

    public Double getLongitude() {
        return longitude;
    }

    public Double getHauteur() {
        return hauteur;
    }

    public Double getYaw() {
        return yaw;
    }

    public Double getPitch() {
        return pitch;
    }

    public Double getFov() {
        return fov;
    }

    public Boolean getActive() {
        return active;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
