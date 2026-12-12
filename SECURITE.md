# Règles de Sécurité — AI Smart Road Surveillance

Ce document définit les règles de sécurité obligatoires et les **interdits stricts** applicables au backend (Spring Boot / Java 21), au frontend (React / TypeScript) et aux services Python (`ai-worker/`, `iot/`, `sumo-service/`, scripts d'entraînement) du projet **AI Smart Road Surveillance**. Toute évolution de code doit respecter ce document et faire l'objet d'une vérification avant validation.

---

## 1. Gestion des clés sensibles et variables d'environnement

1. **Stockage exclusif dans `.env`** : tous les secrets, mots de passe, clés API, identifiants MinIO/PostgreSQL/Keycloak et paramètres sensibles doivent être définis dans `.env` (non versionné, listé dans `.gitignore`).
2. **Import indirect uniquement** :
   - **Backend** : importé via `application.yml` (`${VAR}`) puis injecté dans des records `@ConfigurationProperties` typés.
   - **Frontend** : importé via `import.meta.env.VITE_*` pour la configuration publique uniquement (URL Keycloak, nom du realm, clientId public `smartroad-web`).
   - **Python** : lu uniquement depuis l'environnement (`os.environ` / `Settings` via `pydantic-settings`) avec masquage obligatoire (`repr=False`) sur les champs secrets et rejet des valeurs vides ou placeholders `CHANGE_ME*`.
3. **Aucun secret côté frontend** : aucune clé secrète (`client_secret`, mot de passe DB, clé MinIO, secret JWT) ne doit jamais exister dans une variable `VITE_*` ni dans le bundle React.
4. **Modèle sans secret** : `.env.example` documente les noms de variables avec des placeholders (`CHANGE_ME_*`), jamais de vraies valeurs.

---

## 2. Identité, authentification et contrôle d'accès (Keycloak)

1. **Authentification OIDC avec PKCE `S256`** :
   - Le frontend utilise uniquement le client public `smartroad-web` avec `pkceMethod: "S256"`.
   - Aucun mot de passe utilisateur n'est collecté ni stocké par React ou Spring Boot.
   - Les jetons d'accès restent uniquement en mémoire via `keycloak-js` (jamais dans `localStorage` ou `sessionStorage`).
2. **Validation complète des JWT côté backend (OAuth2 Resource Server)** :
   - Signature vérifiée via le JWKS de Keycloak (`jwk-set-uri`).
   - Émetteur (`iss`) strictement égal au realm `smartroad` : tout jeton d'un autre realm (ex. `ticketflow`, `master`) est refusé (`401`).
   - Audience (`aud`) contenant obligatoirement `smartroad-api` : tout jeton sans cette audience est refusé (`401`).
   - Horodatage (`exp`, `nbf`) validé systématiquement.
3. **Liste blanche stricte des rôles (`SmartRoadRole`)** :
   - Les seuls rôles reconnus par la plateforme sont définis par un **enum exact** identique côté backend et frontend, aligné sur `infra/keycloak/smartroad-realm.json` :

| Rôle (`SmartRoadRole`) | Titulaire autorisé | Usage |
| --- | --- | --- |
| `ADMIN` | Utilisateur humain (`smartroad-web`) | Administration, comptes, paramètres, simulation |
| `REPORT_MANAGER` | Utilisateur humain (`smartroad-web`) | Création, modification et clôture des signalements |
| `OPERATOR` | Utilisateur humain (`smartroad-web`) | Supervision temps réel et arbitrage des alertes |
| `DETECTION_WRITE` | Compte de service uniquement (`smartroad-ai-worker`) | Ingestion interne des détections (`/api/v1/internal/**`) |

   - Tout rôle présent dans un jeton Keycloak qui n'appartient pas à `SmartRoadRole` (ex. `default-roles-smartroad`, `offline_access`, `uma_authorization`) est **ignoré** (filtrage par liste blanche).
4. **Séparation stricte humain / machine** :
   - Les routes `/api/v1/internal/**` exigent exclusivement `SmartRoadRole.DETECTION_WRITE`.
   - Un utilisateur humain (même `ADMIN`) reçoit `403 Forbidden` sur `/api/v1/internal/**`.
5. **Stateless & CORS strict** :
   - Backend configuré en `SessionCreationPolicy.STATELESS`.
   - Origines CORS explicitement configurées via `FRONTEND_ORIGINS` (jamais `*` avec credentials).

---

## 3. Interdits stricts (tolérance zéro)

### TypeScript / Frontend
- **INTERDIT d'utiliser `any`** (`: any`, `as any`, `<any>`, `Array<any>`, `Record<string, any>`). Le mode `"strict": true` de TypeScript doit rester actif.
- **INTERDIT d'utiliser des chaînes libres pour les rôles** : utiliser exclusivement l'enum `SmartRoadRole` et le filtre de liste blanche `parseSmartRoadRoles(...)`.
- **INTERDIT de stocker des jetons ou secrets dans `localStorage`, `sessionStorage` ou cookies non protégés**.
- **INTERDIT d'injecter du HTML non échappé** (`dangerouslySetInnerHTML`, `innerHTML`).
- **INTERDIT de loguer des jetons d'accès** (`console.log(token)`, `console.log(keycloak)`).

### Java / Backend
- **INTERDIT d'utiliser des wildcards non typés (`Collection<?>`, `List<?>`, `Map<?, ?>`) ou des types génériques bruts** dans la sécurité, la conversion JWT ou les réponses API.
- **INTERDIT de renvoyer des `Map<String, Object>` non typés dans les contrôleurs** : utiliser des `record` DTOs fortement typés.
- **INTERDIT d'utiliser des chaînes magiques pour les rôles** dans `SecurityConfig` ou les contrôleurs : utiliser l'enum `SmartRoadRole`.
- **INTERDIT de coder en dur des mots de passe, secrets, clés ou URLs sensibles** dans le code Java : passer par `@ConfigurationProperties` alimenté par `.env`.
- **INTERDIT de concaténer des entrées utilisateur dans des requêtes SQL/JPQL** : requêtes paramétrées uniquement.
- **INTERDIT de loguer les en-têtes `Authorization`, les JWT ou les secrets**.

### Python / Services IA, IoT et scripts
- **INTERDIT de coder en dur des secrets, mots de passe, `client_secret` ou clés MinIO** : lecture exclusive depuis l'environnement (`.env`), aucune valeur secrète par défaut, masquage obligatoire dans `repr` / `__repr__` (`repr=False`) et rejet explicite des placeholders `CHANGE_ME*`.
- **INTERDIT de loguer ou d'exposer des secrets ou jetons** (`access_token`, `client_secret`, `minio_secret_key`, en-têtes `Authorization`) dans les logs, traces d'exceptions, réponses API ou `GET /health`.
- **INTERDIT d'utiliser `allow_origins=["*"]` dans FastAPI / Starlette** : utiliser exclusivement les origines configurées dans `FRONTEND_ORIGINS` (en filtrant `*`), avec `allow_methods` et `allow_headers` restreints.
- **INTERDIT d'accepter des fichiers ou images uploadés sans validation stricte** :
  - Lecture bornée en mémoire (`max_upload_bytes`, maximum 5 Mo par défaut) avant traitement.
  - Vérification des magic bytes (`\xff\xd8\xff` pour JPEG) et du `Content-Type`.
  - Décodage strict (`PIL.Image.open(..., formats=("JPEG",))` + `verify()`) avec plafond de pixels (`max_image_pixels`, protection contre les bombes de décompression).
  - Reprise OCR sur la capture déjà validée, avec un seul nouvel essai et une image de travail limitée à 1 024 pixels sur son plus grand côté.
- **INTERDIT de construire des chemins de fichiers ou des clés S3/MinIO à partir d'entrées non validées (anti-path traversal)** : valider tout identifiant (`camera_id`, `event_id`, etc.) par expression régulière stricte (`^[A-Za-z0-9_-]{1,64}$`) et confiner tout accès disque à un répertoire autorisé via `pathlib.Path.resolve()`.
- **INTERDIT d'utiliser des primitives d'exécution ou de désérialisation dangereuses** : jamais `eval()`, `exec()`, `pickle.loads()` / `pickle.load()`, `yaml.load()` (utiliser `yaml.safe_load()`), ni `subprocess(..., shell=True)` avec des données externes.
- **INTERDIT de concaténer des entrées externes dans des requêtes SQL** (ex. SQLite dans `iot/`) : requêtes paramétrées (`?`) uniquement.
- **INTERDIT de désactiver la validation TLS (`verify=False`) ou d'omettre les timeouts réseau** sur les appels HTTP sortants (`urllib`, `httpx`, clients S3/Keycloak).
- **INTERDIT de charger des artefacts IA non maîtrisés ou d'installer des dépendances non figées** : monter le dossier des modèles en lecture seule (`:ro`) en conteneur, privilégier le format `.onnx` pour l'inférence (éviter les poids pickle non vérifiés) et figer les versions dans `requirements.txt` (`==`).
- **Borner la consommation Redis Streams** à quatre captures actives par défaut dans le worker. Exclure les entrées actives des reprises locales et conserver l'`event_id` d'origine lors de l'envoi du résultat à Spring Boot.

### Données, médias et réseau
- **INTERDIT d'exposer les buckets MinIO en lecture publique** : accès aux clichés uniquement par URL présignées à durée courte délivrées par le backend après vérification des droits.
- **INTERDIT de désactiver la validation TLS/JWT** ou d'ajouter un `permitAll()` sur une route métier ou interne.

---

## 4. Checklist de vérification sécurité

Avant de valider toute modification, vérifier :
1. Aucune occurrence de `any` dans `frontend/src/**`.
2. Aucune occurrence de `Collection<?>`, `List<?>`, `Map<String, Object>` dans les classes de sécurité et contrôleurs de `backend/src/main/java/**`.
3. Tous les rôles passent par l'enum `SmartRoadRole` (backend et frontend).
4. Aucune clé sensible ou mot de passe codé en dur dans le code source ; `.env` est bien ignoré par Git.
5. Côté Python (`ai-worker/`, `iot/`, `sumo-service/`) : aucun secret en dur ni exposé dans `repr`/logs/`/health`, CORS sans `*`, uploads JPEG bornés et validés, identifiants validés contre le path traversal, zéro `eval`/`exec`/`pickle`/`shell=True`, et dépendances figées (`==`).
6. `mvn test` (backend), `npm run build` (frontend) et `python3 -m unittest discover -v` (worker IA) passent sans erreur.
