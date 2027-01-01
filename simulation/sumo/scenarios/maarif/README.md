# Scénario SUMO du Maârif

Le scénario utilise la géométrie routière d’un secteur de Casablanca autour du carrefour de la rue El Kadi Iass et de la rue des Landes. Les cinq véhicules, leurs horaires de départ et leurs matricules sont des données de démonstration fictives.

Le [service Docker SUMO](../../../../sumo-service/README.md) fait repasser chaque véhicule avec le même matricule par défaut. La commande `sumo -c maarif.sumocfg` ci-dessous vérifie les cinq trajets initiaux sans le service HTTP de recirculation.

- Carrefour de référence [nœud OpenStreetMap 455736007](https://www.openstreetmap.org/node/455736007), latitude `33.585956`, longitude `-7.6356758`.
- Limites de la requête OpenStreetMap, en ordre ouest, sud, est, nord, `-7.6393,33.5827,-7.6350,33.5863`. Les voies qui traversent le cadre peuvent se prolonger au-delà de ces limites dans le fichier livré.
- Voie de capture `-176157393#4_0`, à `42 m` sur une longueur de `67,09 m`. Le centre du passage se situe autour de `(347,36 ; 605,02)` dans le repère métrique du réseau SUMO.

## Fichiers et attribution

| Fichier | Contenu |
| --- | --- |
| `maarif.osm.xml.gz` | Réponse compressée de l’API OpenStreetMap pour cette zone, récupérée le 7 décembre 2026. |
| `maarif.net.xml` | Réseau généré avec `netconvert` 1.29.0 et filtré pour les voies accessibles aux voitures, avec 100 tronçons et 133 voies de circulation hors connexions internes. |
| `maarif.rou.xml` | Types de véhicules, trajets et matricules fictifs. Le paramètre `plate` fournit la vérité terrain pour l’évaluation de la lecture d’image. |
| `maarif.sumocfg` | Configuration exécutée par SUMO et référence pour le service conteneurisé. |

**Données géographiques © les contributeurs d’OpenStreetMap**, sous [licence ODbL](https://www.openstreetmap.org/copyright). L’attribution et la licence concernent le fichier source et le réseau qui en dérive. Les valeurs déduites par le convertisseur, les horaires de passage et la circulation simulée servent au PFA. Certaines relations de transport public et restrictions aux limites de l’extrait étaient incomplètes lors de la conversion. Les trois tronçons du trajet retenu et leurs connexions ont été vérifiés en simulation.

## Reproduire et vérifier

À partir de ce dossier, avec SUMO 1.29.0 et `netconvert` dans le `PATH` :

```bash
bash convert.sh
sumo -c maarif.sumocfg --no-step-log --duration-log.statistics
```

Pour récupérer une nouvelle version de la carte, télécharger les données publiques puis les passer au script de conversion. Après une mise à jour, vérifier que les identifiants des voies utilisés par le trajet et la caméra sont toujours présents.

```bash
curl --fail --show-error --location \
  --user-agent 'SmartRoadPFA/0.1 (academic demo map extract)' \
  --output /tmp/maarif.osm.xml \
  'https://api.openstreetmap.org/api/0.6/map?bbox=-7.6393,33.5827,-7.6350,33.5863'
bash convert.sh /tmp/maarif.osm.xml
```

Avec le réseau livré, SUMO 1.29.0 a inséré et terminé les trajets des cinq véhicules. Les traces FCD confirment leur passage à la position caméra `42 m`, à `13,0 s`, `20,0 s`, `26,8 s`, `34,0 s` et `40,8 s`. Le dernier véhicule arrive à `55,6 s`. Cette vérification concerne le trafic SUMO. La capture Godot et la lecture OCR nécessitent leur propre essai.
