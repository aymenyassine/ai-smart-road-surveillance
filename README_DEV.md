# Guide de démarrage rapide — AI Smart Road Surveillance

Ce guide permet de lancer toute l'architecture en **3 étapes** (les 3 modules `backend/`, `ai-worker/` et `frontend/` sont séparés).

## 0. Préparer les secrets locaux (`.env`, ignoré par Git)

```bash
cp .env.example .env
# Puis éditer .env avec vos propres mots de passe et clé JWT (>= 32 caractères)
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
- **Worker IA (FastAPI + ONNX Runtime)** : `http://localhost:8001/health` (flux live MJPEG : `GET /api/v1/stream/{camera_id}`)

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
cd frontend
npm install
npm run dev
```

- Interface Web disponible sur `http://localhost:5173`
- Le proxy Vite redirige automatiquement `/api` et `/ws` vers Spring Boot (`:8080`), et `/ai` vers le Worker IA (`:8001`).

## Lancer la simulation Maârif avec Godot 4.7

Après avoir démarré le Compose principal, Spring Boot et le frontend, lance SUMO
depuis la racine du dépôt, puis ouvre la scène Maârif avec Godot :

```bash
SUMO_START_DELAY=10 docker compose -f docker-compose.sumo.yml up --build -d sumo-service
"${GODOT:-godot}" --editor --path env/godot/simple_godot_car_simulation res://scenes/main/maarif.tscn
```

Attends la fin de l’import des ressources, puis appuie sur **F6** pour jouer la
scène Maârif. `GODOT` peut désigner le chemin du binaire Godot. Avec les ports
par défaut, la scène lit SUMO sur `127.0.0.1:8090` et envoie les captures au
récepteur du Compose principal sur `127.0.0.1:8017`. Si tu changes ces ports,
configure `SMARTROAD_SUMO_URL` et `SMARTROAD_CAPTURE_URL` avant de lancer Godot.

## Arrêter l'infrastructure Docker

```bash
docker compose down
```
