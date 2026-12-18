# AI Smart Road Surveillance

Plateforme de surveillance routière intelligente combinant simulation de trafic **SUMO** sur réseau OpenStreetMap, rendu 3D temps réel **Godot 4**, ingestion **IoT (HTTP / MQTT / Redis Streams / MinIO)**, pipeline d’inférence **IA ONNX (GPU/CPU)** avec OCR des plaques marocaines (chiffres + lettre arabe), backend **Spring Boot 3.5 (Java 21)** et interface de supervision **React / TypeScript**.

---

## 1. Architecture globale

```mermaid
flowchart LR
    OSM["OpenStreetMap / Overpass"] --> SUMO["sumo-service (Python + TraCI)"]
    SUMO -->|Positions & plaques marocaines| GODOT["Godot 4 (Scène 3D + 5 modèles .glb)"]
    GODOT -->|Capture JPEG + event_id| IOT["iot-receiver (FastAPI + SQLite)"]
    GODOT -->|Flux live MJPEG| AI
    IOT -->|Image JPEG| MINIO["MinIO S3 (buckets privés)"]
    IOT -->|Événement MQTT| MQTT["Eclipse Mosquitto"]
    MQTT -->|Pont| REDIS["Redis Streams"]
    REDIS --> AI["ai-worker (FastAPI + ONNX Runtime)"]
    MINIO -->|Lecture cliché| AI
    AI -->|POST /api/v1/internal/detections| BACK["Backend Spring Boot 3.5"]
    BACK <-->|JPA + Flyway| PG["PostgreSQL 18"]
    BACK -->|URL présignées| MINIO
    BACK -->|WebSocket STOMP + REST| FRONT["smartroad-frontend (React 19 + Vite + Leaflet)"]
    KC["Keycloak (PKCE S256)"] <--> FRONT
    KC <--> BACK
    KC <--> AI
```

---

## 2. Structure du dépôt

| Répertoire | Rôle principal |
| --- | --- |
| [`sumo-service/`](sumo-service/) | Microservice Python pilotant SUMO/TraCI : téléchargement OSM, génération des routes (5 `vType`, plaques marocaines `12345\|أ\|6`), projection des caméras sur les voies et exposition GPS (`/vehicles`). |
| [`env/godot/simple_godot_car_simulation/`](env/godot/simple_godot_car_simulation/) | Scène 3D Godot 4 : chargement dynamique des 5 véhicules `.glb` (`berline`, `compacte`, `suv`, `utilitaire`, `break`), plaques minéralogiques 3D, capteurs de passage (`Area3D`) et streaming MJPEG. |
| [`iot/`](iot/) | Récepteur IoT (`iot-receiver`) : réception HTTP des captures Godot, stockage local SQLite, dépôt S3 dans MinIO et publication sur MQTT (`smartroad/passages`). |
| [`ai-worker/`](ai-worker/) | Service FastAPI d’inférence IA (GPU CUDA / CPU) : détection véhicule/plaque, estimation couleur, classification marque/modèle, OCR marocain + classifieur de lettre arabe, serveur MJPEG live. |
| [`backend/`](backend/) | API REST & WebSocket Spring Boot 3.5 (Java 21) : règles métier, déduplication par `event_id`, alertes temps réel, audit, gestion des caméras/signalements, orchestration SUMO/Godot, URLs présignées MinIO. |
| [`smartroad-frontend/`](smartroad-frontend/) | Interface React 19 + TypeScript strict + Tailwind + Leaflet : tableaux de bord Admin/Opérateur, carte multi-zones temps réel (véhicules + caméras), flux MJPEG, arbitrage des alertes. |
| [`infra/`](infra/) | Configuration Keycloak (realm `smartroad`) et Mosquitto. |
| [`colab_training/`](colab_training/) | Notebooks Google Colab et jeux de données synthétiques/3D pour l’entraînement et l’export ONNX des modèles. |
| [`simulation/sumo/`](simulation/sumo/) | Scénarios et configurations SUMO de référence. |

---

## 3. Pipeline d’inférence IA (`ai-worker/`)

Pour chaque cliché JPEG `1280×720` reçu via Redis Streams (ou `POST /api/v1/analyze`), le worker exécute :

1. **Détection véhicule (`vehicle_detector.onnx` — YOLO11n)** :
   - Passage sur l’image complète (seuil `0.35`, classes `VOITURE`, `MOTO`, `BUS`, `CAMION`).
   - En cas d’absence de détection, second passage **zoomé** sur le ROI central-bas (`[0.15w..0.85w, 0.20h..h]`, seuil `0.22`) pour récupérer les véhicules difficiles.
2. **Détection & rectification de plaque (`plate_detector.onnx` + `plate_geometry.py`)** :
   - Localisation dans la `bbox` véhicule (ou ROI zoomé si besoin).
   - **Zoom `3×` (LANCZOS)** automatique sur les propositions `< 140×40 px` avant rectification perspective (`224×60 px`).
3. **Classification marque / modèle (`vehicle_classifier.onnx`)** :
   - Entraîné sur les 5 véhicules de la flotte (`BMW|3 Series Sedan 2012`, `Volkswagen|Golf Hatchback 2012`, `Jeep|Grand Cherokee SUV 2012`, `Mercedes-Benz|Sprinter Van 2012`, `Dodge|Caliber Wagon 2007`).
   - Aligne de manière déterministe `categorie_ia` (`VOITURE` / `CAMION`) lorsque la confiance dépasse `0.60`.
4. **Estimation de couleur (`color_estimator.py`)** :
   - Analyse HSV ciblée sur la carrosserie/capot (`Y ∈ [0.42, 0.72]`, `X ∈ [0.20, 0.80]`).
5. **OCR marocain & lettre arabe (`moroccan_ocr.py` + `arabic_letter_classifier.onnx`)** :
   - Agrandissement (`_upscale_and_sharpen`) des plaques `< 200×55 px` avant segmentation.
   - Segmentation des 3 compartiments (`numéro | lettre arabe | code préfecture`), filtrage sur les lettres civiles marocaines (`CIVIL_MOROCCAN_PLATE_LETTERS`), et repli RapidOCR avec bordure blanche si la plaque n’est pas marocaine.

---

## 4. Règles métier, sécurité & contrats

- **Idempotence** : un même `event_id` conservé de la capture Godot jusqu’à `POST /api/v1/internal/detections` garantit l’absence de doublon de détection ou d’alerte lors d’un rejeu.
- **Rapprochement & alertes (`backend/`)** :
  - Normalisation des plaques via `PlateNormalizer`.
  - Génération d’alertes `VEHICLE_MATCH`, `ATTRIBUTE_MISMATCH` et `LOW_CONFIDENCE`.
  - Cycle d’arbitrage strict : `NEW → UNDER_REVIEW → CONFIRMED | DISMISSED`, avec journalisation complète dans `audit_logs`.
- **Authentification & autorisations** :
  - Utilisateurs authentifiés via Keycloak **PKCE `S256`** (jetons conservés uniquement en mémoire côté React).
  - Contrôle d’accès par rôles (`SmartRoadRole` : `ADMIN`, `OPERATOR`, `DETECTION_WRITE` pour le compte de service `smartroad-ai-worker` sur `/api/v1/internal/**`).
- **Médias & secrets** :
  - Clichés et photos de référence stockés dans des buckets MinIO privés (`smartroad-captures`, `smartroad-references`) et servis uniquement via URL présignées après vérification des droits.
  - Aucun secret versionné : toute la configuration sensible réside dans `.env` (modèle dans [`.env.example`](.env.example)).

---

## 5. Prérequis & démarrage rapide

### Prérequis
- **Docker** & **Docker Compose** (avec NVIDIA Container Toolkit optionnel pour l’accélération CUDA)
- **Java 21** & **Maven** (pour `backend/`)
- **Node.js 20+** & **npm** (pour `smartroad-frontend/`)
- **Godot 4.x** (chemin renseigné dans `GODOT_EXECUTABLE` et `GODOT_PROJECT_PATH` dans `.env`)

### 1) Configurer `.env`
```bash
cp .env.example .env
# Renseigner les mots de passe, secrets Keycloak, SUMO_SERVICE_TOKEN,
# GODOT_EXECUTABLE et GODOT_PROJECT_PATH.
```

### 2) Lancer l’infrastructure Docker
```bash
./start-smartroad.sh
```
Services exposés en local :
- **PostgreSQL 18** : `localhost:5432`
- **MinIO API / Console** : `http://localhost:9000` / `http://localhost:9001`
- **Mosquitto MQTT** : `localhost:1883`
- **Redis Streams** : `localhost:6379`
- **IoT Receiver** : `http://127.0.0.1:8017/health`
- **Worker IA** : `http://127.0.0.1:8001/health` (ou port `AI_WORKER_PORT` défini dans `.env`)
- **SUMO Service** : `http://127.0.0.1:8090/health`

### 3) Lancer le Backend Spring Boot
```bash
cd backend
mvn spring-boot:run
```
API disponible sur `http://localhost:8080/api/v1/health` (migrations Flyway exécutées automatiquement au démarrage).

### 4) Lancer le Frontend React
```bash
cd smartroad-frontend
npm install
npm run dev
```
Interface disponible sur `http://localhost:5173`.

---

## 6. Piloter une simulation multi-zones

1. Se connecter en tant qu’**ADMIN** et ouvrir l’onglet **Simulation**.
2. Cliquer sur la carte Leaflet pour choisir le **centre** de la zone OpenStreetMap, régler le **rayon** (`250–1500 m`) et le **nombre de véhicules** (`1–50`).
3. Placer de **1 à 8 caméras** dans le cercle (ou charger les caméras déjà enregistrées dans la zone via *Charger caméras de la zone*).
4. Cliquer sur **Démarrer** :
   - Le backend enregistre les caméras, demande à `sumo-service` de télécharger/convertir le réseau OSM et lance Godot.
   - Les véhicules apparaissent en temps réel sous forme de **points rouges mobiles** sur les cartes Leaflet (*Simulation* et *Supervision*).
   - Le menu déroulant de **Caméras virtuelles** permet de visualiser le flux MJPEG en direct de chaque caméra active.
   - Utiliser **Mettre en pause**, **Relancer** ou **Arrêter** pour contrôler le cycle de simulation.

---

## 7. Vérifications & tests

| Module | Commande | Couverture |
| --- | --- | --- |
| `backend/` | `mvn test` | Tests unitaires et d’intégration (sécurité Keycloak, règles métier, simulation, contrôleurs). |
| `smartroad-frontend/` | `npm run build` | Vérification TypeScript stricte (`tsc -b`, zéro `any`) et build Vite. |
| `ai-worker/` | `docker run --rm -v "$PWD/ai-worker:/work:ro" -w /work pfa-ai-worker python3 -m unittest discover -v` | Pipeline IA, zoom YOLO/OCR, client backend, endpoints FastAPI et flux MJPEG. |
| `sumo-service/` | `cd sumo-service && python3 -m unittest discover -v` | Génération de routes OSM, plaques marocaines, placement caméras et API HTTP. |
| Godot | `"$GODOT_EXECUTABLE" --headless --path env/godot/simple_godot_car_simulation --check-only --script res://scripts/sumo/maarif.gd --quit` | Validation syntaxique GDScript. |

---

## 8. Documentation complémentaire

- [Guide de démarrage détaillé](README_DEV.md)
- [Variables d’environnement & infrastructure](ENVIRONNEMENT.md)
- [État courant du projet](ETAT_DU_PROJET.md)
- [Consignes d’architecture et de développement](AGENTS.md)
