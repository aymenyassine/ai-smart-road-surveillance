-- Register the North and West stations used by scenes/main/surveillance.tscn.
-- The scene is a schematic intersection, so these map points are approximate
-- positions around the Maârif center rather than surveyed coordinates.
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
VALUES
    ('north', 'Caméra Nord — intersection simulée', 33.5862, -7.6328, 6.0, 0.0, -20.0, 70.0, TRUE),
    ('west', 'Caméra Ouest — intersection simulée', 33.5861, -7.6329, 6.0, 0.0, -20.0, 70.0, TRUE)
ON CONFLICT (id) DO NOTHING;
