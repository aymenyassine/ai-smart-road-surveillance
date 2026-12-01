# Raisonnement Approfondi (Deep Reasoning) — Diagramme d'Activité & Diagramme de Packages

**Projet :** AI Smart Road Surveillance (PFA — EMSI)  
**Objectif :** Construire, raisonner de manière exhaustive et vérifier l'ensemble des choix, actions, branches nominales, cas d'exception, packages et dépendances avant leur intégration UML vectorielle (TikZ) dans [`rapport_smart_road.tex`](rapport_smart_road.tex).

---

## 1. Sources de vérité et contraintes d'alignement

Afin de garantir une cohérence absolue avec le reste du rapport PFA, la conception des deux nouveaux diagrammes UML s'appuie strictement sur :

1. **Les 3 acteurs humains & le cloisonnement RBAC strict :**
   - `ADMIN` : authentification, gestion des comptes/rôles/activation, configuration générale, pilotage de la simulation (`START`, `PAUSE`, `RESUME`, `STOP`), consultation de l'historique, des statistiques et des journaux d'audit.
   - `REPORT_MANAGER` : authentification, ajout/modification/clôture des signalements fictifs (`ACTIF` $\to$ `CLOS`), téléversement de la photo de référence, recherche/consultation du registre.
   - `OPERATOR` : authentification, supervision en temps réel (WebSocket), examen des alertes (`NEW` $\to$ `UNDER_REVIEW`), comparaison visuelle capture/référence, arbitrage obligatoire (`CONFIRMED` ou `DISMISSED`), consultation historique et statistiques.
2. **Les 5 entités métier du diagramme de classes (Section 3.2) + audit :**
   - `Utilisateur`, `Signalement`, `Simulation`, `Detection`, `Alerte` (+ table `audit_logs` de PostgreSQL 18).
3. **Les énumérations exactes :**
   - `Role` : `ADMIN`, `REPORT_MANAGER`, `OPERATOR`
   - `StatutSignalement` : `ACTIF`, `CLOS`
   - `StatutSimulation` : `RUNNING`, `PAUSED`, `STOPPED`
   - `TypeAlerte` : `VEHICLE_MATCH`, `ATTRIBUTE_MISMATCH`, `LOW_CONFIDENCE`
   - `StatutAlerte` : `NEW`, `UNDER_REVIEW`, `CONFIRMED`, `DISMISSED`
4. **L'architecture cible à 8 composants (Section 3.4) + entraînement ML déporté :**
   - Hors Docker : **Godot 4** (Simulation 3D) et **React 19 + TypeScript** (Navigateur).
   - Docker Compose (`smartroad-net`) : **MinIO (S3)**, **Eclipse Mosquitto 2.0 (+ Bridge MQTT $\to$ Redis)**, **Redis Streams**, **Worker IA Python (FastAPI + OpenCV + ONNX Runtime)**, **Spring Boot 3.5 (Java 21)**, **PostgreSQL 18 (+ Flyway)**.
   - Hors-ligne / GPU distant : **CVAT + PyTorch/CUDA $\to$ Export ONNX**.

---

## 2. Deep Reasoning — Diagramme d'Activité (Cycle complet avec tous les choix)

### 2.1 Pourquoi un cycle complet multi-couloirs (Swimlanes) ?

Un diagramme d'activité réduit au seul traitement d'une alerte manquerait des décisions majeures du système (contrôle d'accès RBAC, préparation des signalements, états `START`/`PAUSE`/`STOP` de la simulation, résilience S3 avant MQTT, cas de faux déclenchement YOLO, plaque occultée, reprise `PEL`/`XAUTOCLAIM` Redis).  
Il faut donc modéliser **le cycle opérationnel intégral**, depuis la connexion d'un utilisateur jusqu'à l'archivage final de la décision d'arbitrage et/ou l'arrêt propre de la simulation.

### 2.2 Choix topologique des 4 couloirs (Partitions UML)

Pour obtenir un diagramme **lisible sur une page A4** et **topologiquement planaire (zéro croisement de flèches entre couloirs)**, les responsabilités sont réparties en **4 couloirs adjacents** selon le graphe réel d'interactions :

| Couloir | Partition UML | Composants regroupés | Voisins directs |
| :---: | :--- | :--- | :--- |
| **1** | **Acteurs & Portail React (RBAC)** | `ADMIN`, `REPORT_MANAGER`, `OPERATOR` via React 19 | Couloir 2 |
| **2** | **Backend Spring Boot & PostgreSQL** | Sécurité JWT/BCrypt, REST, `AlertService`, WebSocket, JPA, PG 18 | Couloirs 1, 3, 4 |
| **3** | **Simulation 3D & Bus IoT** | Godot 4, MinIO (S3), Mosquitto (MQTT), Bridge, Redis Streams | Couloirs 2, 4 |
| **4** | **Worker IA Python (ONNX)** | Consumer Redis, OpenCV 4.11, YOLO11n/12n ONNX, RapidOCR/fast-plate-ocr | Couloirs 3, 2 |

> **Vérification de planarité :**
> - `1 <-> 2` : Auth, CRUD, commandes, push WS, arbitrage (adjacents).
> - `2 <-> 3` : Commandes MQTT `START/PAUSE/STOP` & statut (adjacents).
> - `3 <-> 4` : `XREADGROUP`, `GetObject` S3, `XACK` / `PEL` (adjacents).
> - `4 -> 2` : Retour webhook `POST /api/v1/internal/detections` via un corridor horizontal dédié sous la boucle Godot (zéro croisement).

### 2.3 Décomposition exhaustive des phases, actions et 12 points de décision (D1 à D12)

#### Phase 1 — Authentification & contrôle d'accès RBAC

- **Nœud initial (`●`)** dans le Couloir 1.
- **A1 (Couloir 1) :** Saisir identifiants (`login`, mot de passe) et envoyer `POST /api/v1/auth/login`.
- **A2 (Couloir 2) :** Vérifier le hachage `BCrypt` et le drapeau `actif == true` dans PostgreSQL (`users`).
- **Décision D1 — `[Authentification valide ?]` (Couloir 2) :**
  - `[Non]` (mot de passe erroné, login inconnu ou compte désactivé) $\to$ **A3 :** Refuser l'accès (`HTTP 401/403`) et journaliser la tentative $\to$ retour vers **A1** (nouvelle saisie) ou sortie.
  - `[Oui]` $\to$ **A4 :** Générer et retourner le jeton **JWT** signé (incluant le rôle RBAC).

#### Phase 2 — Aiguillage RBAC et opérations par rôle

- **Décision D2 — `[Rôle RBAC du jeton JWT ?]` (Couloir 1) :**
  - **Branche `[REPORT_MANAGER]` :**
    - **A5 (Couloir 1) :** Choisir l'opération sur le registre (`Créer`, `Modifier`, `Clôturer` ou `Consulter` un signalement) et joindre éventuellement la photo de référence.
    - **A6 (Couloir 2) :** Valider les champs (Jakarta Validation), déposer la photo de référence sur **MinIO** (`smartroad-references`) et persister le `Signalement` (`ACTIF` ou `CLOS`) dans PostgreSQL + `audit_logs`.
    - $\to$ **Nœud de fin de flux (`⊗`)** (le référentiel actif est immédiatement disponible pour le moteur de vérification **D10**).
  - **Branche `[OPERATOR]` :**
    - **A7 (Couloir 1) :** Ouvrir la console de supervision temps réel (connexion **WebSocket** + cache TanStack Query) et consulter le flux / l'historique $\to$ se met en écoute des alertes poussées en Phase 6.
  - **Branche `[ADMIN]` :**
    - **Décision D3 — `[Type d'action ADMIN ?]` (Couloir 1) :**
      - `[Comptes / Config / Audit]` $\to$ **A8 (Couloir 1 $\to$ 2) :** Créer/modifier/activer/désactiver un compte, attribuer un rôle, ajuster les paramètres (ex. seuil OCR) ou consulter les journaux d'audit dans PostgreSQL $\to$ **Fin de flux (`⊗`)**.
      - `[Piloter simulation]` $\to$ **A9 (Couloir 1) :** Sélectionner scénario, densité du trafic et commande (`START`, `PAUSE`, `RESUME`, `STOP`) via `POST /api/v1/simulations/control`.
      - **A10 (Couloir 2) :** Créer/mettre à jour la session `simulation_runs` dans PostgreSQL et publier l'ordre sur Mosquitto (`smartroad/commands`).

#### Phase 3 — Cycle de simulation 3D, capture S3 et mise en file asynchrone (Couloir 3)

- **A11 (Couloir 3) :** Recevoir la commande MQTT `smartroad/commands` dans Godot 4.
- **Décision D4 — `[Commande de pilotage reçue ?]` (Couloir 3) :**
  - `[STOP]` $\to$ **A12 :** Arrêter la génération de trafic, publier `status = STOPPED` sur Mosquitto $\to$ Spring Boot horodate `endedAt` dans `simulation_runs` $\to$ **Nœud final (`◉`)**.
  - `[PAUSE]` $\to$ **A13 :** Suspendre le mouvement des véhicules, publier `status = PAUSED` $\to$ boucle d'attente d'une nouvelle commande (`RESUME` ou `STOP`) vers **D4**.
  - `[START / RESUME]` $\to$ **A14 :** Générer les véhicules multi-catégories, exécuter la circulation 3D et émettre la télémétrie (`smartroad/status`).
- **A15 (Couloir 3) :** Lorsqu'un véhicule franchit un capteur IoT (`Cam01..N`), déclencher la capture `Camera3D` en JPEG.
- **A16 (Couloir 3) :** Déposer la capture JPEG sur **MinIO** (`HTTP PUT` dans `smartroad-captures`) **avant** toute publication MQTT (élimine toute *race condition*).
- **Décision D5 — `[Upload MinIO S3 réussi ?]` (Couloir 3) :**
  - `[Non]` (timeout / erreur S3) $\to$ **A17 :** Journaliser l'erreur localement et réessayer / ignorer sans émettre d'événement MQTT orphelin $\to$ retour vers la boucle de trafic **A14**.
  - `[Oui (s3_key obtenu)]` $\to$ **A18 :** Publier l'événement léger (`event_id`, `camera_id`, `sensor_id`, `s3_key`, `ts`) sur Mosquitto (`smartroad/passages`, QoS 1), puis le **Bridge MQTT $\to$ Redis** exécute `XADD` dans `smartroad:passages`.
- **Barre de synchronisation Fork (`===`) :**
  - *Branche parallèle 1 (Couloir 3)* : Retour vers la boucle continue de circulation (**A14**, vérifiant toute nouvelle commande **D4**).
  - *Branche parallèle 2 (Couloir 3 $\to$ 4)* : Traitement asynchrone du passage par le Worker IA Python.

#### Phase 4 — Pipeline d'inférence IA & résilience Redis PEL (Couloir 4)

- **A19 (Couloir 4) :** Consommer une tâche dans le Consumer Group `ia-workers` via `XREADGROUP` (entrée placée en `PEL`), puis télécharger le cliché en mémoire depuis MinIO (`GetObject` via `s3_key`).
- **A20 (Couloir 4) :** Décoder et prétraiter l'image avec **OpenCV 4.11** (CLAHE, redimensionnement) et lancer la détection de véhicules **YOLO11n/12n (ONNX Runtime)**.
- **Décision D6 — `[Image valide ET véhicule détecté ?]` (Couloir 4) :**
  - `[Non]` (image corrompue ou faux déclenchement capteur sans véhicule) $\to$ **A21 :** Journaliser l'événement vide et acquitter immédiatement la tâche Redis (`XACK`) pour ne pas bloquer la file $\to$ **Fin de flux (`⊗`)**.
  - `[Oui]` $\to$ **A22 :** Extraire la classe du véhicule, la boîte englobante (`bbox`), la couleur dominante sur le ROI et lancer la localisation de plaque (YOLO ONNX).
- **Décision D7 — `[Plaque d'immatriculation localisée ?]` (Couloir 4) :**
  - `[Non]` (plaque masquée, angle extrême ou hors champ) $\to$ **A23 :** Construire un résultat JSON avec `matricule = null` et `confianceOcr = 0.0` (permettra la génération d'une alerte `LOW_CONFIDENCE` côté Spring Boot).
  - `[Oui]` $\to$ **A24 :** Recadrer la zone plaque, exécuter l'OCR ONNX (**RapidOCR / fast-plate-ocr**), appliquer le filtrage regex du format fictif et calculer `confianceOcr`.
- **Merge** des branches D7 $\to$ **A25 (Couloir 4) :** Transmettre le résultat JSON structuré vers Spring Boot via `POST /api/v1/internal/detections`.
- **Décision D8 — `[Réponse Spring Boot = HTTP 200 OK ?]` (Couloir 4) :**
  - `[Non]` (indisponibilité temporaire du backend ou timeout) $\to$ **A26 :** Ne **pas** émettre `XACK` ; la tâche reste sécurisée dans la **PEL** Redis Streams et est reprise automatiquement après timeout via `XAUTOCLAIM` (retour vers **A19**).
  - `[Oui]` $\to$ **A27 :** Acquitter définitivement la tâche dans Redis Streams (`XACK`) $\to$ Worker prêt pour le passage suivant (**Fin de flux worker `⊗`**).

#### Phase 5 — Persistance, vérification métier et classification des alertes (Couloir 2)

- **A28 (Couloir 2) :** Valider le DTO entrant et persister la `Detection` dans PostgreSQL (`detection_events`, contenant `image_s3_key` sans aucun BLOB).
- **Décision D9 — `[confianceOcr >= seuilOcr ET matricule exploitable ?]` (Couloir 2) :**
  - `[Non]` (lecture incertaine ou plaque absente) $\to$ **A29 :** Créer une alerte de type **`LOW_CONFIDENCE`** (`statut = NEW`, `signalement = null`) dans PostgreSQL $\to$ rejoint **Merge Alertes**.
  - `[Oui]` $\to$ **A30 :** Interroger PostgreSQL (`wanted_vehicles`) pour rechercher un `Signalement` de statut **`ACTIF`** correspondant au `matriculeExtrait`.
- **Décision D10 — `[Signalement ACTIF trouvé ?]` (Couloir 2) :**
  - `[Non]` (véhicule non recherché ou signalement déjà `CLOS`) $\to$ **A31 :** Conserver la détection en historique **sans créer d'alerte** $\to$ **Fin de flux (`⊗`)**.
  - `[Oui]` $\to$ **A32 :** Comparer les attributs visuels détectés (couleur dominante, catégorie, marque/modèle si disponible) aux attributs de référence du signalement.
- **Décision D11 — `[Attributs visuels cohérents ?]` (Couloir 2) :**
  - `[Oui]` $\to$ **A33 :** Créer une alerte de type **`VEHICLE_MATCH`** (`statut = NEW`, liée à `detection` et `signalement`) $\to$ rejoint **Merge Alertes**.
  - `[Non]` $\to$ **A34 :** Créer une alerte de type **`ATTRIBUTE_MISMATCH`** (`statut = NEW`, renseigner `ecartDetecte`, liée à `detection` et `signalement`) $\to$ rejoint **Merge Alertes**.
- **Merge Alertes (Couloir 2) :**
  - **A35 (Couloir 2) :** Générer les **URL présignées MinIO** à durée limitée (cliché capturé + photo de référence si signalement lié) et diffuser la notification temps réel via **WebSocket** vers le frontend React.

#### Phase 6 — Examen visuel et arbitrage humain obligatoire (Couloirs 1 $\leftrightarrow$ 2)

- **A36 (Couloir 1 — Opérateur / React) :** Recevoir la notification WebSocket, charger les images directement depuis **MinIO (HTTPS)** sans surcharger Spring Boot, superposer les boîtes englobantes et scores OCR.
- **A37 (Couloir 1 $\to$ 2) :** L'opérateur ouvre l'alerte pour examen $\to$ transition contrôlée **`NEW` $\to$ `UNDER_REVIEW`**. L'opérateur compare la capture, la plaque lue, le score OCR et la fiche de référence éventuelle.
- **Décision D12 — `[Décision d'arbitrage de l'opérateur ?]` (Couloir 1) :**
  - `[Confirmer l'alerte]` $\to$ **A38 :** Choisir **`CONFIRMED`** (+ commentaire optionnel).
  - `[Rejeter (fausse alerte / erreur IA)]` $\to$ **A39 :** Choisir **`DISMISSED`** (+ saisie du motif de rejet).
- **Merge Décision (Couloir 1 $\to$ 2) :**
  - **A40 (Couloir 1 $\to$ 2) :** Envoyer `POST /api/v1/alerts/{id}/decision` (REST + JWT).
  - **A41 (Couloir 2) :** Horodater (`decidedAt`), mettre à jour le statut final dans `alerts`, enregistrer la trace dans `audit_logs` (PostgreSQL) et actualiser les agrégations statistiques.
  - **A42 (Couloir 1) :** Confirmer la mise à jour dans le tableau de bord (historique & graphiques Recharts) $\to$ **Nœud final (`◉`)**.

---

### 2.4 Audit de vérification du Diagramme d'Activité

| Critère de vérification | Statut | Preuve / Couverture dans le cycle |
| :--- | :---: | :--- |
| Tous les besoins fonctionnels BF1–BF8 couverts ? | **OK** | BF1 (D3/D4), BF2 (A15–A18/D5), BF3 (A20/D6/D7), BF4 (A24), BF5 (A5–A6), BF6 (A30–A32/D9–D11), BF7 (A35), BF8 (A36–A42/D12). |
| Tous les rôles RBAC présents & isolés ? | **OK** | D2 route strictement `ADMIN`, `REPORT_MANAGER`, `OPERATOR` selon la matrice de permissions. |
| Tous les types d'alertes présents ? | **OK** | `LOW_CONFIDENCE` (D9=Non), `VEHICLE_MATCH` (D11=Oui), `ATTRIBUTE_MISMATCH` (D11=Non). |
| Tous les statuts d'alerte traversés dans le bon ordre ? | **OK** | `NEW` (A29/A33/A34) $\to$ `UNDER_REVIEW` (A37) $\to$ `CONFIRMED` (A38) ou `DISMISSED` (A39). |
| Cas normal (sans alerte) couvert ? | **OK** | D10=Non $\to$ A31 (détection archivée sans alerte). |
| Cas d'exception et de résilience couverts ? | **OK** | Auth invalide (D1=Non), échec upload S3 (D5=Non), image vide/sans véhicule (D6=Non), plaque occultée (D7=Non), panne backend / PEL + `XAUTOCLAIM` (D8=Non). |
| Aucune action coercitive autonome ? | **OK** | Toute alerte aboutit obligatoirement à l'arbitrage humain D12. |
| Syntaxe UML 2.5 respectée ? | **OK** | Nœud initial `●`, Fork `===`, 12 Decision/Merge `◊` avec gardes exhaustives `[...]`, Flow Final `⊗`, Activity Final `◉`. |

---

## 3. Deep Reasoning — Diagramme de Packages (Architecture modulaire UML)

### 3.1 Rôle du diagramme de packages dans le rapport

Le **diagramme de packages UML** complète le diagramme de classes (vue entités) et les schémas d'architecture technique (vue déploiement/conteneurs) en formalisant **l'organisation logique du code source en modules et sous-packages cohésifs**, ainsi que les **dépendances orientées** autorisées entre eux. Il démontre directement la satisfaction des besoins non fonctionnels de **modularité**, **maintenabilité**, **isolation des flux** et **évolutivité**.

### 3.2 Découpage complet des packages et sous-packages

La plateforme est structurée en **9 packages principaux** répartis en 4 strates claires :

#### Strate 1 — Clients & Producteurs (Hors Docker)
1. **`frontend.web` (`«subsystem»` — React 19 + TypeScript)**
   - `auth.rbac` : `AuthContext`, `ProtectedRoute`, décodage JWT & gardes de rôles.
   - `ui.pages` : Espaces dédiés (`Admin`, `Signalements`, `Supervision`, `Historique & Stats`).
   - `ui.components` : Overlay boîtes englobantes, comparaison capture/référence, graphiques Recharts 3.
   - `state.realtime` : Cache serveur TanStack Query v5 et client WebSocket push.
   - `services.api` : Clients REST typés (`/api/v1/**`) et chargement direct HTTPS MinIO.

2. **`simulation.godot` (`«subsystem»` — Godot 4 + GDScript)**
   - `world.scene3d` : Infrastructure routière 3D (`Road Generator 0.9.4`), voies et éclairage.
   - `traffic.vehicles` : Générateur multi-catégories, trajectoires et plaques fictives.
   - `sensors.anpr` : Caméras virtuelles `Camera3D` (`Cam01..N`) et capteurs IoT de passage.
   - `comms.io` : Upload `HTTP PUT` vers MinIO et client MQTT (`passages`, `status`, `commands`).

#### Strate 2 — Médiation, File Asynchrone & Stockage Média (`«infrastructure»` — Docker)
3. **`storage.minio` (`«infrastructure»` — MinIO API S3)**
   - `api.s3` : Endpoints S3 (`:9000`), signature `SigV4` et URLs présignées HTTPS.
   - `buckets` : Isolation `smartroad-captures` (Godot) et `smartroad-references` (Spring Boot) + ILM.

4. **`broker.mqtt` (`«infrastructure»` — Eclipse Mosquitto 2.0 + Bridge)**
   - `topics` : `smartroad/passages`, `smartroad/commands`, `smartroad/status` (QoS 1, ACL, LWT).
   - `bridge.redis` : Connecteur léger transférant les passages MQTT vers Redis (`XADD`).

5. **`queue.redis` (`«infrastructure»` — Redis Streams)**
   - `streams` : Journal borné `smartroad:passages` (`MAXLEN ~ 10000`).
   - `consumer.pel` : Consumer Group `ia-workers`, liste `PEL`, `XACK`, `XAUTOCLAIM` et persistance AOF.

#### Strate 3 — Services Applicatifs & Inférence (Docker)
6. **`backend.core` (`«subsystem»` — Spring Boot 3.5 / Java 21)**
   - `security` : Spring Security, filtre JWT stateless, hachage BCrypt, règles RBAC.
   - `web.api` : Contrôleurs REST (`/auth`, `/reports`, `/alerts`, `/simulations`, `/internal/detections`, `/stats`) & DTOs.
   - `realtime.ws` : Serveur WebSocket pour diffusion push instantanée des alertes.
   - `service.business` : `AlertService`, `ReportService`, `SimulationService`, `AuditStatsService`.
   - `domain.model` : Entités (`Utilisateur`, `Signalement`, `Simulation`, `Detection`, `Alerte`, `AuditLog`) & Enums.
   - `persistence.jpa` : Repositories Spring Data JPA, HikariCP et scripts de migration Flyway.
   - `integration` : Client MQTT Spring (`commands`/`status`) et SDK MinIO (upload réf. + presigner).

7. **`ai.worker` (`«subsystem»` — Python 3.12 + FastAPI + ONNX Runtime)**
   - `consumer.api` : Boucle `XREADGROUP` / `XACK` Redis + endpoints FastAPI (`/health`, métriques).
   - `vision.preprocess` : Client MinIO `GetObject` en mémoire + prétraitement OpenCV 4.11 & couleur ROI.
   - `inference.onnx` : Détecteur YOLO11n/12n (`.onnx`), moteur OCR (RapidOCR / fast-plate-ocr) & fusion confiance.
   - `client.callback` : Webhook HTTP `POST /api/v1/internal/detections` avec gestion de résilience PEL.

#### Strate 4 — Persistance Relationnelle & Entraînement ML Offline
8. **`database.postgres` (`«infrastructure»` — PostgreSQL 18)**
   - `schema.tables` : 6 tables (`users`, `simulation_runs`, `wanted_vehicles`, `detection_events`, `alerts`, `audit_logs`) sans BLOB.
   - `migrations.wal` : Historique `flyway_schema_history`, index B-Tree ciblés et journaux WAL ACID.

9. **`ml.training_offline` (`«offline»` — Pipeline d'apprentissage GPU déporté)**
   - `dataset.cvat` : Collecte Godot, annotation CVAT, partitionnement Train/Val/Test (YOLO + OCR).
   - `training.export` : Entraînement PyTorch/CUDA distant et export quantifié `.onnx` (FP16/INT8).

---

### 3.3 Graphe complet des 12 dépendances UML et preuve d'acyclicité (DAG)

| # | Package source | Stéréotype UML | Package cible | Contrat / Rôle |
| :-: | :--- | :---: | :--- | :--- |
| 1 | `frontend.web` | `«call»` | `backend.core` | API REST + JWT et flux temps réel WebSocket |
| 2 | `frontend.web` | `«access»` | `storage.minio` | Lecture directe HTTPS des médias par URL présignée |
| 3 | `simulation.godot` | `«use»` | `storage.minio` | Dépôt `HTTP PUT` des clichés JPEG (`s3_key`) |
| 4 | `simulation.godot` | `«pub/sub»` | `broker.mqtt` | Publication `passages`/`status` & abonnement `commands` |
| 5 | `broker.mqtt` | `«bridge»` | `queue.redis` | Injection asynchrone `XADD` dans `smartroad:passages` |
| 6 | `backend.core` | `«use»` | `storage.minio` | Upload photo de référence & signature d'URLs présignées |
| 7 | `backend.core` | `«pub/sub»` | `broker.mqtt` | Envoi commandes `START/PAUSE/STOP` & réception `status` |
| 8 | `backend.core` | `«persist»` | `database.postgres` | Accès JDBC/JPA transactionnel & migrations Flyway |
| 9 | `ai.worker` | `«consume»` | `queue.redis` | Consommation `XREADGROUP`, gestion `PEL` et `XACK` |
| 10 | `ai.worker` | `«access»` | `storage.minio` | Téléchargement en mémoire (`GetObject`) via `s3_key` |
| 11 | `ai.worker` | `«call»` | `backend.core` | Retour JSON `POST /api/v1/internal/detections` |
| 12 | `ml.training_offline` | `«deploy»` | `ai.worker` | Livraison des poids optimisés `.onnx` (YOLO + OCR) |

**Preuve d'absence de cycles (DAG strict) :**
On peut définir un ordre topologique strict sur les 9 packages :
$$\texttt{ml.training\_offline} \prec \texttt{frontend.web} \prec \texttt{simulation.godot} \prec \texttt{ai.worker} \prec \texttt{backend.core} \prec \texttt{broker.mqtt} \prec \texttt{queue.redis} \prec \texttt{storage.minio} \prec \texttt{database.postgres}$$
*(Note : `ai.worker` consomme `queue.redis` et appelle `backend.core`, tandis que `backend.core` ne dépend ni de `ai.worker` ni de `queue.redis` ; `broker.mqtt` alimente `queue.redis` sans retour vers `backend.core` ni `ai.worker`. L'orientation est donc **100 % acyclique**.)*

**Règles d'isolation vérifiées :**
- `frontend.web` n'accède jamais directement à `database.postgres`, `queue.redis`, `broker.mqtt`, `ai.worker` ni `simulation.godot`.
- `simulation.godot` n'a aucune dépendance directe vers `backend.core`, `ai.worker`, `queue.redis` ou `database.postgres`.
- `ai.worker` n'accède jamais directement à `database.postgres` ni à `broker.mqtt`.
- `backend.core` ne réalise aucun calcul IA et ne sert aucun flux binaire d'image aux navigateurs.

---

## 4. Plan d'intégration dans `rapport_smart_road.tex`

1. **Positionnement dans le Chapitre 3 (Conception) :**
   - `3.1` Diagramme de cas d'utilisation (existant)
   - `3.2` Diagramme de classes (existant)
   - `3.3` Diagramme de séquence (existant)
   - **`3.4` Diagramme d'activité** *(NOUVEAU — Figure `fig:activity_diagram` + tableau de synthèse des 12 points de décision D1–D12)*
   - **`3.5` Diagramme de packages** *(NOUVEAU — Figure `fig:package_diagram` + tableau de synthèse des dépendances et principes d'isolation)*
   - `3.6` Architecture générale et architectures détaillées (ex-3.4)
   - `3.7` Maquettes des interfaces (ex-3.5)
2. **Mises à jour rédactionnelles de cohérence :**
   - Introduction générale (mention des 5 diagrammes UML : cas d'utilisation, classes, séquence, activité et packages).
   - Introduction et conclusion du Chapitre 3 (mention harmonisée des 5 diagrammes UML).
3. **Charte graphique & vérification visuelle :**
   - Palette EMSI identique (`burgundy`, `darknavy`, `softrose`, `techgodot`, `techspring`, `techreact`, `techteal`, `techminio`, `techredis`, `techpurple`, `techdb`).
   - Compilation double passe `pdflatex` + rendu PNG via `pdftoppm` + inspection visuelle pixel par pixel pour certifier zéro chevauchement de texte, zéro débordement de marge et lisibilité optimale.
