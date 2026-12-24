# Consignes pour AI Smart Road Surveillance

Ces consignes s’appliquent à tout le dépôt. Le PFA simule des passages de véhicules à plaques fictives. L’IA extrait les observations du cliché, Spring Boot les compare aux signalements actifs et un opérateur arbitre les alertes.

## Avant de modifier le code

- Consulter [ETAT_DU_PROJET.md](ETAT_DU_PROJET.md) pour identifier le lot, son périmètre et son critère de validation. Vérifier les points d’entrée sur la branche courante avant de supposer qu’une liaison annoncée fonctionne déjà.
- Lire [SECURITE.md](SECURITE.md) et [CLEAN_CODE.md](CLEAN_CODE.md). Pour lancer les services, suivre [README_DEV.md](README_DEV.md) et [ENVIRONNEMENT.md](ENVIRONNEMENT.md).
- Pour toute modification UI/UX frontend, suivre le workflow [.agents/frontend/WORKFLOW.md](.agents/frontend/WORKFLOW.md) et les skills associés dans [.agents/skills/](.agents/skills/) (zéro `any`, tokens sémantiques OKLCH, accessibilité WCAG 2.2 AA).

## Repères dans le dépôt

### Organisation du travail en équipe

L’orchestrateur définit le périmètre du lot, ses interfaces et ses critères d’acceptation. Il répartit l’implémentation entre trois ou quatre agents selon la tâche, avec un responsable par fichier partagé. Si les places sont limitées, enchaîner les interventions par vagues.

Un testeur distinct exerce les entrées publiques, les cas d’échec et les reprises. Un validateur indépendant compare le résultat à la consigne de l’orchestrateur, à `SECURITE.md` et à `CLEAN_CODE.md`. Pour chaque écart, l’orchestrateur renvoie le constat à l’agent chargé du code, puis fait rejouer le test concerné et revoir la correction avant de clôturer le lot.

### Modules

| Répertoire | Responsabilité |
| --- | --- |
| `simulation/sumo/`, `sumo-service/` | Réseau du Maârif, trafic fictif et positions fournies par SUMO/TraCI. |
| `env/godot/simple_godot_car_simulation/`, `iot/` | Scène 3D, capture JPEG et réception HTTP. Le prototype IoT conserve les passages dans SQLite et publie sur MQTT. |
| `ai-worker/` | Service FastAPI, inférence sur CPU et client authentifié du backend dans `app/backend_client.py`. |
| `backend/` | Spring Boot, Java 21, PostgreSQL et migrations Flyway. Contient les règles métier et publie les alertes après validation de la transaction. |
| `smartroad-frontend/`, `frontend/`, `infra/keycloak/` | Application React/TypeScript par rôles active (`smartroad-frontend/`), interface historique (`frontend/`) et configuration du realm `smartroad` (`infra/keycloak/`). |

Pour la démo Maârif, consulter [le guide du scénario](docs/ARCHITECTURE_MAARIF.md). Le matricule fourni par SUMO sert de vérité terrain pour mesurer l’OCR. Le matricule transmis comme lecture IA doit provenir du JPEG. Pour tester le raccordement via MinIO et Redis Streams, vérifier quel broker reçoit les passages. Les deux fichiers Compose publient MQTT sur le port hôte `1883` par défaut.

## Contrats à préserver

- Conserver le même `event_id` de la capture à `POST /api/v1/internal/detections`, y compris lors d’une reprise. Un rejeu doit laisser une seule détection et ne doit pas dupliquer l’alerte.
- Dans le backend, réutiliser `PlateNormalizer` et les règles `VEHICLE_MATCH`, `ATTRIBUTE_MISMATCH` et `LOW_CONFIDENCE`. Respecter le cycle `NEW → UNDER_REVIEW` puis `CONFIRMED` ou `DISMISSED`. Enregistrer la décision et son auteur dans l’audit.
- Garder les contrôleurs fins, les entrées et sorties HTTP en DTO Java `record` typés et les transactions dans les services. Côté React, passer par les hooks et les appels API typés. Garder TypeScript strict, sans `any`.
- Utiliser `SmartRoadRole` pour les autorisations. Les routes `/api/v1/internal/**` exigent `DETECTION_WRITE` via le compte de service du worker. Pour les utilisateurs, conserver PKCE `S256` et les jetons en mémoire. Le backend vérifie notamment l’émetteur et l’audience `smartroad-api`.
- Garder les secrets dans le fichier local `.env` ignoré par Git. Documenter les variables dans `.env.example` avec des valeurs fictives. Réserver `VITE_*` à la configuration publique. Servir les clichés et photos depuis des buckets MinIO privés via des URL présignées après contrôle des droits.

## Vérifications

Exécuter les commandes depuis le répertoire indiqué, avec les dépendances du module installées.

| Répertoire | Commande | Vérification |
| --- | --- | --- |
| `backend/` | `mvn test` | Tests Java, dont la sécurité et les règles métier. |
| `smartroad-frontend/` (ou `frontend/`) | `npm run build` | Typage TypeScript et compilation Vite. |
| `ai-worker/` | `python3 -m unittest discover -v` | Tests Python, dont le client backend et la démo OCR. Le test d’image utilise Tesseract lorsqu’il est disponible. |

Avant de déclarer un lot validé, appliquer les checklists de sécurité et de qualité et vérifier le critère du lot. Pour une modification du parcours complet, suivre le même `event_id` du passage simulé jusqu’à l’historique React, vérifier le cliché et rejouer l’événement pour contrôler la déduplication. Dans le compte rendu, préciser les vérifications exécutées et celles qui restent à faire.
