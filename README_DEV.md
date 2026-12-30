# Guide de démarrage rapide — AI Smart Road Surveillance

Ce guide permet de lancer l'architecture de développement : l'infrastructure Docker, le backend Spring Boot et l'interface par rôles `smartroad-frontend/`.

La recherche de lieux des écrans Caméras et Simulation envoie le texte saisi au fournisseur Nominatim lors de la validation explicite. `GEOCODING_BASE_URL` permet de choisir un serveur compatible. Par défaut, il s'agit du service public OpenStreetMap. Celui-ci impose notamment une limite de 1 requête par seconde pour l'application et interdit l'autocomplétion. Le backend limite les requêtes et met les résultats en cache en mémoire pour une instance. En cas de déploiement multi-instance, prévoir une limitation partagée ou un fournisseur adapté. Éviter de saisir des données confidentielles. Voir la [politique Nominatim](https://operations.osmfoundation.org/policies/nominatim/).

## 0. Préparer les secrets locaux (`.env`, ignoré par Git)

```bash
cp .env.example .env
# Puis éditer .env avec vos propres mots de passe et clé JWT (>= 32 caractères)
# Générer un jeton avec « openssl rand -hex 32 », puis remplacer SUMO_SERVICE_TOKEN.
```

## 1. Démarrer l'infrastructure Docker (PostgreSQL 18, MinIO, Mosquitto, Redis, Worker IA)

Depuis la racine `PFA/`, lance le démarrage automatique :

```bash
./start-smartroad.sh
```

Le script utilise CUDA si le pilote NVIDIA et le NVIDIA Container Toolkit permettent à Docker d’accéder au GPU. Sinon, il lance la configuration CPU. Si CUDA est disponible dans le conteneur mais échoue à l’initialisation, le worker charge les modèles sur CPU.

Pour vérifier le fournisseur choisi pour les modèles installés, charge-les depuis le worker :

```bash
docker compose exec -T ai-worker python - <<'PYTHON'
from pathlib import Path
from app.onnx_runtime import create_onnx_session

for model in sorted(Path("/app/models").glob("*.onnx")):
    print(model.name, create_onnx_session(model).get_providers()[0])
PYTHON
```

Pour lancer directement la configuration CPU :

```bash
docker compose up -d --build
```

Services disponibles :
- **PostgreSQL 18** : `localhost:5432` (base `smartroad`)
- **MinIO Console S3** : `http://localhost:9001` (identifiants définis dans votre `.env`) — buckets créés automatiquement : `smartroad-captures` et `smartroad-references`
- **Eclipse Mosquitto (MQTT)** : `localhost:1883`
- **Redis Streams** : `localhost:6379`
- **Worker IA (FastAPI + ONNX Runtime)** : `http://localhost:8001/health` (flux live MJPEG : `GET /api/v1/stream/{camera_id}`). Le port hôte est limité à `127.0.0.1`; Godot publie au plus une image JPEG par seconde et par caméra sur le worker. Le flux live est destiné au poste local, et ses routes restent sans authentification tant que le port demeure lié à la boucle locale.
- **Contrôleur SUMO** : `http://127.0.0.1:8090/health`; il attend les commandes du backend et ne démarre le trafic que depuis le panneau Simulation ADMIN. Ses routes privées exigent `SUMO_SERVICE_TOKEN`.

### OCR des plaques marocaines du Maârif

Le worker utilise RapidOCR pour les chiffres et le modèle arabe PP-OCRv5 mobile pour la lettre centrale de la caméra `maarif-pilot`. Installe une fois le modèle officiel [RapidAI](https://github.com/RapidAI/RapidOCR/blob/v3.10.0/python/rapidocr/default_models.yaml) depuis la racine du projet :

```bash
model_tmp=$(mktemp)
curl -fL --max-time 120 \
  https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.0/onnx/PP-OCRv5/rec/arabic_PP-OCRv5_rec_mobile.onnx \
  -o "$model_tmp" &&
printf '%s  %s\n' c1192e632d0baa9146ae5b756a0e635e3dc63c1733737ebfd1629e87144e9295 "$model_tmp" |
  sha256sum -c - &&
install -m 0644 "$model_tmp" ai-worker/models/arabic_PP-OCRv5_rec_mobile.onnx
rm -f "$model_tmp"
```

Lance ensuite `./start-smartroad.sh ai-worker`. Les traitements s’exécutent localement. Une plaque partielle ou ambiguë est enregistrée sans matricule exploitable.

Poids PaddleOCR, conversion ONNX RapidOCR. [Licence Apache-2.0 et attribution du modèle](https://github.com/RapidAI/RapidOCR/blob/main/python/MODEL_LICENSES.md).

## 2. Démarrer le Backend Spring Boot 3.5 (Java 21)

```bash
cd backend
mvn spring-boot:run
```

- API disponible sur `http://localhost:8080/api/v1/health`
- Les tables PostgreSQL (`utilisateurs`, `cameras`, `signalements`, `detections`, `alertes`, `simulation_runs`, `audit_logs`) sont créées automatiquement par **Flyway** (`V1__init_schema.sql`).

## 3. Démarrer le Frontend React 19 + Vite

```bash
cd smartroad-frontend
npm install
npm run dev
```

- Interface Web disponible sur `http://localhost:5173`
- Le proxy Vite redirige automatiquement `/api` et `/ws` vers Spring Boot (`:8080`), et `/ai` vers le Worker IA (`:8001`).

## Piloter une simulation depuis le frontend

Après le Compose, Spring Boot et le frontend, connecte-toi avec un compte ADMIN,
puis ouvre **Simulation**. Le service SUMO est déjà disponible dans le Compose;
le bouton **Démarrer** lui demande de préparer un réseau OpenStreetMap à partir
du centre cliqué sur la carte, du rayon et du nombre de véhicules, puis le
backend lance Godot sur ce réseau. Les positions et orientations des caméras
sont envoyées à la scène et conservées pour les captures.

Le backend doit s'exécuter sur la machine qui dispose de Godot. Lorsque Maven
est lancé depuis `backend/`, Spring Boot importe le `.env` situé à la racine du
dépôt. Configure `GODOT_EXECUTABLE` et `GODOT_PROJECT_PATH` dans ce fichier. Si
`godot` n'est pas dans le `PATH`, mets le chemin absolu du binaire, par exemple
`GODOT_EXECUTABLE=/chemin/absolu/vers/Godot`. Le chemin du projet peut rester
`GODOT_PROJECT_PATH=../env/godot/simple_godot_car_simulation`.

Pour des raisons de charge et de disponibilité OpenStreetMap, le rayon est limité à 250–1500 m,
le trafic à 1–50 véhicules et les caméras à 1–8 par run. Les départs restent espacés
d'environ une minute pour ne pas multiplier la densité lorsque le nombre total de véhicules
augmente. Les points de départ et d'arrivée sont choisis aléatoirement; chaque trajet est
ensuite routé via une caméra configurée. L'affectation tourne entre les caméras : si le nombre
de véhicules est au moins égal au nombre de caméras, chacune reçoit au moins un passage.
La préparation échoue avec une explication si une caméra ne peut pas être associée à une route
accessible ou si SUMO ne peut pas produire un trajet qui la traverse. Cette garantie porte sur
les trajets générés pour ce run dans le réseau sélectionné, pas sur toutes les routes possibles
de la zone. L'API OSM peut refuser une zone sans routes connectées; dans ce cas le backend
indique l'échec et nettoie le run partiel. La carte affiche l'attribution © OpenStreetMap.

Le Compose séparé reste disponible pour démarrer le contrôleur SUMO seul :

```bash
docker compose -f docker-compose.sumo.yml up --build -d sumo-service
```

## Arrêter l'infrastructure Docker

```bash
docker compose down
```
