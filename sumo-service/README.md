# Service SUMO pour Godot

Le service Docker lance SUMO 1.29.0 sans interface graphique et publie les
instantanés de la simulation par HTTP sur le poste local.
Lancer depuis la racine du dépôt une fois le scénario Maârif installé.

```bash
docker compose -f docker-compose.sumo.yml up --build -d sumo-service
curl http://127.0.0.1:8090/health
curl http://127.0.0.1:8090/network
curl http://127.0.0.1:8090/vehicles
```

Le dossier `./simulation/sumo/scenarios/maarif` est monté en lecture seule
sous `/scenario`. Le fichier de configuration par défaut est
`/scenario/maarif.sumocfg`. Utiliser des chemins relatifs à ce fichier pour
les autres fichiers SUMO du scénario.

| Variable | Valeur par défaut | Effet |
| --- | --- | --- |
| `SUMO_SCENARIO_DIR` | `./simulation/sumo/scenarios/maarif` | Dossier sur l’hôte |
| `SUMO_CONFIG` | `/scenario/maarif.sumocfg` | Configuration dans le conteneur |
| `SUMO_HTTP_PORT` | `8090` | Port local sur l’hôte |
| `SUMO_SPEED` | `1` | Facteur de cadence de la simulation |
| `SUMO_CONTINUOUS` | `1` | Réinsère chaque véhicule après son arrivée. Utiliser `0` pour un seul passage par véhicule. |
| `SUMO_START_DELAY` | `5` | Délai en secondes réelles pour relier Godot avant le premier pas |
| `SUMO_MAX_SECONDS` | `0` | Limite facultative en secondes simulées. `0` désactive cette limite. |

## Contrat de lecture

- `GET /health` indique que le scénario a été chargé avec succès.
- `GET /network` retourne `lanes`, la liste des voies hors voies internes de carrefour. Chaque voie contient `id`, `width` en mètres et une polyligne `shape` sous la forme `[[x,y],…]`.
- `GET /vehicles` retourne le temps simulé (`time` en secondes), `finished` et la liste `vehicles`. Chaque véhicule expose `id`, `x`, `y`, `angle`, `length`, `plate` et `vtype`. Les coordonnées SUMO représentent le milieu du pare-chocs avant. Le cap vaut 0° vers le nord (axe Y SUMO positif) et croît dans le sens horaire. Les chaînes de plaque sont lues depuis `<param key="plate" value="…"/>` dans le scénario.

Par défaut, chaque véhicule attend sept secondes simulées après son arrivée, puis reprend son trajet avec la même plaque. L’horloge SUMO continue d’avancer. Pour arrêter la circulation et le service, utiliser `docker compose -f docker-compose.sumo.yml stop sumo-service`. En mode `SUMO_CONTINUOUS=0` ou après une limite de durée, le dernier instantané reste disponible. `docker compose -f docker-compose.sumo.yml restart sumo-service` remet l’horloge à zéro.

## Vérification sans avoir téléchargé la carte

Ce scénario synthétique fournit une seule voie et une seule voiture avec
une plaque fictive.

```bash
SUMO_SCENARIO_DIR=./sumo-service/fixtures/smoke \
SUMO_CONFIG=/app/smoke/smoke.sumocfg \
SUMO_CONTINUOUS=0 \
docker compose -f docker-compose.sumo.yml up --build -d sumo-service
curl http://127.0.0.1:8090/network
curl http://127.0.0.1:8090/vehicles
```

L’image construit le fichier réseau de test avec `netconvert`. Le véhicule
`smoke-car` reste en circulation environ 25 secondes après le délai initial.
