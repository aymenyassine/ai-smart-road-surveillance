-- ==============================================================================
-- AI Smart Road Surveillance — Migration initiale Flyway (PostgreSQL 18)
-- ==============================================================================

CREATE TABLE utilisateurs (
    id              BIGSERIAL PRIMARY KEY,
    login           VARCHAR(64) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    nom             VARCHAR(80) NOT NULL,
    prenom          VARCHAR(80) NOT NULL,
    role            VARCHAR(32) NOT NULL CHECK (role IN ('ADMIN', 'REPORT_MANAGER', 'OPERATOR')),
    actif           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cameras (
    id              VARCHAR(64) PRIMARY KEY,
    nom             VARCHAR(100) NOT NULL,
    latitude        DOUBLE PRECISION NOT NULL,
    longitude       DOUBLE PRECISION NOT NULL,
    hauteur         DOUBLE PRECISION NOT NULL DEFAULT 6.0,
    yaw             DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    pitch           DOUBLE PRECISION NOT NULL DEFAULT -20.0,
    fov             DOUBLE PRECISION NOT NULL DEFAULT 70.0,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE signalements (
    id              BIGSERIAL PRIMARY KEY,
    matricule       VARCHAR(32) NOT NULL,
    marque          VARCHAR(64),
    modele          VARCHAR(64),
    couleur         VARCHAR(32),
    categorie       VARCHAR(32),
    motif           TEXT NOT NULL,
    statut          VARCHAR(16) NOT NULL DEFAULT 'ACTIF' CHECK (statut IN ('ACTIF', 'CLOS')),
    photo_ref_key   VARCHAR(255),
    created_by      BIGINT REFERENCES utilisateurs(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at       TIMESTAMPTZ
);

CREATE TABLE detections (
    id              BIGSERIAL PRIMARY KEY,
    event_id        VARCHAR(64) NOT NULL UNIQUE,
    camera_id       VARCHAR(64) REFERENCES cameras(id),
    captured_at     TIMESTAMPTZ NOT NULL,
    matricule_lu    VARCHAR(32),
    categorie_ia    VARCHAR(32),
    couleur_ia      VARCHAR(32),
    confiance_yolo  DOUBLE PRECISION,
    confiance_ocr   DOUBLE PRECISION,
    image_s3_key    VARCHAR(255) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE alertes (
    id              BIGSERIAL PRIMARY KEY,
    detection_id    BIGINT NOT NULL REFERENCES detections(id),
    signalement_id  BIGINT REFERENCES signalements(id),
    type_alerte     VARCHAR(32) NOT NULL CHECK (type_alerte IN ('VEHICLE_MATCH', 'ATTRIBUTE_MISMATCH', 'LOW_CONFIDENCE')),
    statut          VARCHAR(24) NOT NULL DEFAULT 'NEW' CHECK (statut IN ('NEW', 'UNDER_REVIEW', 'CONFIRMED', 'DISMISSED')),
    decision_motif  TEXT,
    decided_by      BIGINT REFERENCES utilisateurs(id),
    decided_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE simulation_runs (
    id              BIGSERIAL PRIMARY KEY,
    scenario        VARCHAR(100) NOT NULL,
    etat            VARCHAR(24) NOT NULL CHECK (etat IN ('RUNNING', 'PAUSED', 'STOPPED')),
    started_by      BIGINT REFERENCES utilisateurs(id),
    started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    stopped_at      TIMESTAMPTZ
);

CREATE TABLE audit_logs (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT REFERENCES utilisateurs(id),
    action          VARCHAR(64) NOT NULL,
    cible           VARCHAR(128),
    details         TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index B-Tree pour recherches rapides et historique
CREATE INDEX idx_signalements_matricule_statut ON signalements (matricule, statut);
CREATE INDEX idx_detections_captured_at ON detections (captured_at DESC);
CREATE INDEX idx_detections_matricule ON detections (matricule_lu);
CREATE INDEX idx_alertes_statut_created ON alertes (statut, created_at DESC);
CREATE INDEX idx_audit_logs_created ON audit_logs (created_at DESC);
