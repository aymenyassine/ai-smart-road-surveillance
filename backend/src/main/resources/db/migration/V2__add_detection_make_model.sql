-- ==============================================================================
-- AI Smart Road Surveillance — Lot 6 : Marque et modèle IA sur detections
-- ==============================================================================

ALTER TABLE detections
    ADD COLUMN marque_ia VARCHAR(64),
    ADD COLUMN modele_ia VARCHAR(64),
    ADD COLUMN confiance_marque DOUBLE PRECISION;
