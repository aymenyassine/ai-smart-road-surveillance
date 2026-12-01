# Guide de démarrage rapide — AI Smart Road Surveillance

Ce guide permet de lancer toute l'architecture en **3 étapes** (les 3 modules `backend/`, `ai-worker/` et `frontend/` sont séparés).

## 0. Préparer les secrets locaux (`.env`, ignoré par Git)

```bash
cp .env.example .env
# Puis éditer .env avec vos propres mots de passe et clé JWT (>= 32 caractères)
```

## 1. Démarrer l'infrastructure Docker (PostgreSQL 18, MinIO, Mosquitto, Redis, Worker IA)

Depuis la racine `PFA/` :

```bash
docker compose up -d --build
```

Services disponibles :
- **PostgreSQL 18** : `localhost:5432` (base `smartroad`)
- **MinIO Console S3** : `http://localhost:9001` (identifiants définis dans votre `.env`) — buckets créés automatiquement : `smartroad-captures` et `smartroad-references`
- **Eclipse Mosquitto (MQTT)** : `localhost:1883`
- **Redis Streams** : `localhost:6379`
- **Worker IA (FastAPI + ONNX Runtime)** : `http://localhost:8001/health` (flux live MJPEG : `GET /api/v1/stream/{camera_id}`)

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

## Arrêter l'infrastructure Docker

```bash
docker compose down
```
