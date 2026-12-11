# Modèles 3D de véhicules (`.glb`)

Ce dossier accueille les 5 modèles 3D au format **glTF binaire (`.glb`)** chargés dynamiquement par `scripts/vehicles/npc_car_controller.gd` selon la variante SUMO (`vtype`).

Si un fichier `.glb` est absent ou invalide, le contrôleur bascule automatiquement sur le maillage de repli `scenes/vehicles/sedan.obj` (`BodyMesh`).

## Fichiers attendus et attributions (CC-BY 4.0)

| Fichier attendu | Variante SUMO (`vtype`) | Classe `vehicle_classifier_labels.json` | Source Sketchfab | Auteur | Licence |
| --- | --- | --- | --- | --- | --- |
| `berline.glb` | `berline` | `BMW\|3 Series Sedan 2012` | [BMW 3 Series E90 (2004-2012)](https://sketchfab.com/3d-models/bmw-3-series-e90-2004-2012-e14e0b434bfc4fa5ae28c10fe9379fb4) | Merc_TV | CC-BY 4.0 |
| `compacte.glb` | `compacte` | `Volkswagen\|Golf Hatchback 2012` | [Volkswagen Golf 6 (A6)](https://sketchfab.com/3d-models/volkswagen-golf-6-a6-8d8a301cee5143e9a6f25519e32dde21) | Mona x Supercars | CC-BY 4.0 |
| `suv.glb` | `suv` | `Jeep\|Grand Cherokee SUV 2012` | [2013 Jeep Grand Cherokee SRT8](https://sketchfab.com/3d-models/2013-jeep-grand-cherokee-srt8-00ab3bd2d08942a7ae80b7eaf5c8cfc6) | DisneyCars | CC-BY 4.0 |
| `utilitaire.glb` | `utilitaire` | `Mercedes-Benz\|Sprinter Van 2012` | [Mercedes-Benz Sprinter](https://sketchfab.com/3d-models/mercedes-benz-sprinter-152f62800be34652af0545487129ca2e) | Savelliy 07 | CC-BY 4.0 |
| `break.glb` | `break` | `Dodge\|Caliber Wagon 2007` | [2007 Dodge Caliber](https://sketchfab.com/3d-models/2007-dodge-caliber-fb3acb8148254368a5852f05fe2b2973) | 007 | CC-BY 4.0 |

## Normalisation automatique dans Godot

Chaque `.glb` placé dans ce dossier est normalisé à l'exécution sous `VisualRoot/ModelRoot` (`y = -0.405`) :

- Orientation vers `+Z` (`yaw_offset_deg` par variante + rotation automatique de 90° si `size.x > size.z * 1.1`).
- Mise à l'échelle uniforme basée sur la longueur cible `target_size.z` de la variante SUMO.
- Centrage sur les axes `X`/`Z` et alignement du bas de l'AABB au sol (`y = 0` dans `ModelRoot`).
- Conservation des matériaux PBR natifs avec limitation douce (`metallic <= 0.25`, `roughness >= 0.35`) sur les `StandardMaterial3D` afin d'éviter les reflets bleus miroir du ciel.
- Positionnement automatique des plaques d'immatriculation (`FrontPlate` / `RearPlate`) et ajustement des boîtes de collision (`CollisionShape3D`, `PassageTarget/Shape`).
