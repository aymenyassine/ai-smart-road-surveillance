-- Register the camera used by the Maârif Godot scene and AI ingestion pipeline.
INSERT INTO cameras (
    id,
    nom,
    latitude,
    longitude,
    hauteur,
    yaw,
    pitch,
    fov,
    active
)
VALUES (
    'maarif-pilot',
    'Caméra pilote Maârif',
    33.5861,
    -7.6328,
    6.0,
    0.0,
    -20.0,
    70.0,
    TRUE
)
ON CONFLICT (id) DO NOTHING;
