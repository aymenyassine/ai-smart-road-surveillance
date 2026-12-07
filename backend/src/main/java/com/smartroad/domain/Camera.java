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

    private static final double DEFAULT_HAUTEUR = 6.0;
    private static final double DEFAULT_YAW = 0.0;
    private static final double DEFAULT_PITCH = -20.0;
    private static final double DEFAULT_FOV = 70.0;

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "nom", nullable = false, length = 100)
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
    private Boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected Camera() {
    }

    public Camera(String id, String nom, Double latitude, Double longitude) {
        this.id = id;
        this.nom = nom;
        this.latitude = latitude;
        this.longitude = longitude;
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
