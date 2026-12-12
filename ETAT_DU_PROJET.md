# AI Smart Road Surveillance — projet, fonctionnalités et avancement

État au **8 décembre 2026**, établi à partir du dépôt local, du journal Colab et des vérifications ci-dessous. **Les lots 0 à 9 sont terminés côté implémentation. Les quatre modèles ONNX (`vehicle_detector`, `plate_detector`, `vehicle_classifier`, `arabic_letter_classifier`) et leurs labels sont installés et actifs sur GPU (`CUDAExecutionProvider`) dans `smartroad-ai-worker`, avec les 5 modèles 3D `.glb` réalistes intégrés dans Godot Maârif.** Le parcours complet Maârif de Godot 4.7.2 à React est validé en direct : **8/9 (88,9 %)** de plaques marocaines exactes sur le passage live, **100 % de justesse marque/modèle (`0.98–1.00`)** sur les véhicules `.glb` reconnus (BMW 3 Series, VW Golf 6, Jeep Grand Cherokee, Dodge Caliber), alertes temps réel (`VEHICLE_MATCH`, `ATTRIBUTE_MISMATCH`, `LOW_CONFIDENCE`), latence **~290 ms** sur GPU T500 et **139/139 tests Python OK**. Voir le [rapport détaillé des tests Maârif](docs/TESTS_ET_REMARQUES_MAARIF.md) et le [guide de la démo Maârif](docs/ARCHITECTURE_MAARIF.md).

## Mise à jour du 12 décembre 2026

La branche `feat/ocr-reessais-paralleles` prolonge `feat/plaque-marocaine-realiste`, où les plaques fictives Godot ont été agrandies de 15 %. Le worker Redis accepte jusqu’à quatre captures simultanément et démarre les suivantes dès qu’une place se libère.

Quand l’OCR renvoie une lecture vide et qu’une zone de plaque est disponible sur Maârif, le pipeline réessaie une fois sur cette zone agrandie jusqu’à 2× et contrastée. Il transmet le résultat final avec le même `event_id`, y compris si le matricule reste absent. La reprise Redis préserve le compteur de tentatives des captures déjà actives dans le worker.

La vérification dans l’environnement Docker du worker a exécuté 141 tests, dont 140 réussis et un ignoré. Un test de concurrence vérifie qu’un troisième passage peut être traité pendant que deux autres attendent. Le worker a aussi lu correctement les cinq JPEG fictifs Godot lors d’analyses parallèles. Le déploiement et le rejeu de cette branche en circulation dans Maârif restent à vérifier.

À Maârif, la caméra de capture est centrée sur la voie à 1,40 m du sol. Le capteur repère l’arrivée du véhicule et le franchissement du seuil de 4,50 m de profondeur optique par sa plaque avant déclenche un JPEG. La profondeur visible dans l’image dépend du pas de simulation et du moment du rendu.

Le test graphique du capteur a produit un JPEG unique à 4,475 m pour chacun des quatre passages contrôlés d’une compacte et d’un utilitaire. Un essai isolé avec SUMO en circulation a fourni cinq JPEG `maarif-pilot` et le worker a lu les cinq matricules exactement. Cet essai n’a pas écrit dans l’historique applicatif.

Les vitres et les pneus du Sprinter ont reçu des matériaux plus sombres pour rendre sa silhouette lisible sur les captures.

## 1. Objectif du PFA

AI Smart Road Surveillance est un prototype académique de surveillance routière. Le projet simule le passage de véhicules équipés de plaques fictives devant des caméras virtuelles. L’IA doit détecter le véhicule et sa plaque sur l’image, lire le matricule par OCR et transmettre le résultat au backend. Le backend rapproche cette lecture des signalements actifs. Une alerte éventuelle est soumise à un opérateur, qui consulte les images et décide de la confirmer ou de la rejeter.

Les véhicules, plaques et signalements de la démonstration sont fictifs. L’extension au Maârif vise à reprendre la géographie d’un secteur réel de Casablanca pour y faire circuler ce trafic simulé.

## 2. Utilisateurs et fonctionnalités cibles

| Rôle | Parcours prévu par le rapport |
| --- | --- |
| Administrateur (`ADMIN`) | Gérer les comptes, rôles et paramètres. Choisir la densité et le scénario, démarrer, mettre en pause, reprendre ou arrêter la simulation. Configurer les caméras et consulter la télémétrie et le journal d’audit. |
| Gestionnaire des signalements (`REPORT_MANAGER`) | Rechercher, créer, modifier ou clôturer une fiche. Renseigner un matricule, des caractéristiques de référence et, si disponible, une photo. |
| Opérateur (`OPERATOR`) | Suivre les caméras et la file d’alertes, comparer le cliché à la fiche de référence, confirmer ou rejeter l’alerte et consulter les détections passées. |

Les huit maquettes du rapport couvrent la connexion, le tableau de bord, la supervision en direct, le registre des signalements, le formulaire de fiche, l’historique et les statistiques, le pilotage de la simulation et l’administration.

### Règles de détection et d’alerte

| Résultat d’un passage | Comportement cible |
| --- | --- |
| Lecture exploitable, sans fiche active correspondante | Conserver la détection dans l’historique, sans alerte. |
| Plaque correspondant à une fiche active | Créer une alerte `VEHICLE_MATCH`. |
| Plaque correspondante avec un écart sur un attribut observable | Créer une alerte `ATTRIBUTE_MISMATCH` et présenter les écarts disponibles à l’opérateur. |
| Lecture incertaine | Conserver le score et le cliché. Une alerte `LOW_CONFIDENCE` peut être créée selon le seuil et la règle à calibrer, même sans fiche liée. |

Le cycle prévu est `NEW → UNDER_REVIEW → CONFIRMED` ou `DISMISSED`. La décision finale revient à l’opérateur et doit rester traçable. La comparaison de catégorie et de couleur dépend des sorties du modèle. La marque et le modèle peuvent rester des informations de référence tant que leur reconnaissance n’est pas validée.

## 3. Architecture cible du rapport

1. **Acquisition.** Dans Godot 4, un capteur déclenche un cliché JPEG. Le cliché est déposé dans MinIO (S3), puis un événement MQTT publie l’`event_id`, la caméra, l’heure et la clé `s3_key`.
2. **Mise en file.** Mosquitto reçoit le passage. Un pont MQTT → Redis Streams le place dans une file consommée par le worker IA. Le groupe de consommateurs doit permettre la reprise des messages en attente après une panne.
3. **Analyse.** Le worker Python/FastAPI récupère l’image, applique les traitements OpenCV et un détecteur YOLO exporté en ONNX, recadre la plaque et lit le texte par OCR. Le rapport retient YOLO11n/YOLO12n et RapidOCR ou fast-plate-ocr comme candidats pour l’inférence locale sur CPU. Le cadrage initial évoquait PaddleOCR. Le choix final dépend des essais sur les plaques fictives du projet.
4. **Vérification métier.** Spring Boot (Java 21) persiste la détection dans PostgreSQL, la compare aux fiches actives et crée si nécessaire une alerte. `event_id` permet de tracer le passage et d’éviter les doublons lors des reprises.
5. **Supervision.** React/TypeScript reçoit les alertes par WebSocket et consulte les données par API REST. Les captures et photos de référence sont destinées à être affichées via des URL MinIO présignées. L’interface prévoit une carte Leaflet, les flux caméras, l’historique et les statistiques.

## 4. État dans les fichiers du projet

| Besoin du rapport | Ce qui existe dans le code | Ce qu’il reste à faire |
| --- | --- | --- |
| **BF1 — Contrôle de la simulation** | `simple_godot_car_simulation` possède une scène de surveillance et un gestionnaire de trafic sur des parcours locaux. **Lot 5** : entité `SimulationRun`, API `/api/v1/simulation/**` (`start`, `pause`, `resume`, `stop`, `status`, `runs` + audit, réservé `ADMIN`) et écran React `SimulationPanel`. | Relier les commandes de simulation backend (MQTT) au pilotage effectif de Godot/SUMO. |
| **BF2 — Capture automatique** | Les postes virtuels et la scène Maârif déclenchent des JPEG. **Lot 9 terminé** : Godot envoie le cliché par HTTP au récepteur IoT, qui enregistre le passage dans SQLite, dépose le JPEG dans MinIO et publie l’`event_id` et la `s3_key` sur MQTT. Le pont transfère les métadonnées à Redis Streams. | Rejouer le scénario Maârif avec les modèles ONNX finaux. |
| **BF3 — Détection véhicule/plaque** | Les lots 7 à 9 fournissent le pipeline d’analyse et la consommation automatique depuis Redis Streams et MinIO. Les deux détecteurs et le classifieur marque/modèle sont installés dans `ai-worker/models/` avec les labels. | Évaluer les trois modèles sur les captures Godot du Maârif, avec CUDA lorsqu’il est accessible et le CPU sur les postes sans GPU utilisable. |
| **BF4 — Lecture OCR** | **Lots 7 & 8 + Solution 1 OCR marocain validés** : `MoroccanPlateOcr` (segmentation dynamique par barres `\|`, RapidOCR chiffres 14/14, classifieur ONNX dédié `arabic_letter_classifier.onnx` 28 lettres arabes sur GPU CUDA), routage multi-caméras avec repli `RapidOcrEngine` pour plaques synthétiques (`PFA-001`). Rejeu sur 14 captures Maârif : **10/14 (71,4 %)** exactes (**3/3** `48021\|ب\|6`, **5/5** `ب`, **3/3** `ه`, **261,5 ms** en régime établi). | Affiner la précision sur `أ` (2 rejets `null`) et `د` (2 confusions `ذ`/`ظ`) et rejouer le parcours complet jusqu’aux alertes React. |
| **BF5 — Gestion des signalements** | **Lot 2 & Lot 5 validés** : API CRUD + clôture `/api/v1/signalements/**` (`REPORT_MANAGER`/`ADMIN` en écriture, `OPERATOR` en lecture), unicité active, normalisation `PlateNormalizer`, upload réel d’image vers MinIO (`POST /api/v1/signalements/photo`, 5 Mo max, JPEG/PNG/WEBP), audit `audit_logs`, écrans React `SignalementsPanel` et `SignalementFormModal`. | Terminé sur le périmètre backend/frontend. |
| **BF6 — Comparaison et persistance** | **Lots 1, 3, 5 & 6 validés** : `POST /api/v1/internal/detections` (`DETECTION_WRITE`), déduplication idempotente `event_id`, règles `VEHICLE_MATCH`, `ATTRIBUTE_MISMATCH` (incluant marque/modèle IA) et `LOW_CONFIDENCE` (Strategy Pattern), historique filtrable `GET /api/v1/detections` et KPIs `GET /api/v1/stats/overview`. | Terminé sur le périmètre backend/frontend. |
| **BF7 — Notification** | **Lot 4 validé** : WebSocket STOMP (`/ws` → `/topic/alerts`) authentifié par JWT Keycloak, publication `AFTER_COMMIT` (`AlertWebSocketPublisher`), réception temps réel sans rechargement dans React (`useAlertStream`). | Terminé sur le périmètre backend/frontend. |
| **BF8 — Arbitrage humain** | **Lots 3 & 5 validés** : API `/api/v1/alerts/**` (`OPERATOR`/`ADMIN`), State Guard `NEW → UNDER_REVIEW → CONFIRMED/DISMISSED`, `CurrentUserService` + `audit_logs`, modale React `AlertDecisionModal` (prise en charge, confirmation et rejet motivé). | Terminé sur le périmètre backend/frontend. |
| **BF9 — Carte et caméras en direct** | **Lot 4 validé** : API caméras, carte Leaflet centrée sur le Maârif et URL MinIO présignées pour les captures et les photos. Le lot 9 alimente MinIO à partir des captures Godot. Le worker expose le flux MJPEG sur `GET /api/v1/stream/{camera_id}`. | Vérifier l’affichage des captures du parcours automatisé dans React et le raccordement du flux MJPEG dans l’interface. |
| **Sécurité, historique et administration** | **Lots 0, 5, 7 & 8 validés** : Keycloak `smartroad` (PKCE `S256`, Resource Server JWT `iss` + `aud` + liste blanche `SmartRoadRole`), RBAC complet sur toutes les routes, écran `HistoryStatsPanel`, règles Java/TS/Python consignées dans [SECURITE.md](SECURITE.md) et [CLEAN_CODE.md](CLEAN_CODE.md), audit Python CONFORME. | Ajouter éventuellement un écran dédié d’administration des comptes/audit si demandé pour la soutenance. |

Le [Compose principal](docker-compose.yml) configure PostgreSQL, MinIO, Mosquitto, Redis, le récepteur IoT et le worker IA. Le pont MQTT → Redis Streams et le consommateur sont activés par défaut. Le récepteur intégré est publié sur `127.0.0.1:8017` par défaut. Le [Compose IoT](iot/compose.yaml) sert aux essais isolés. Les deux configurations publient MQTT sur le port hôte `1883` par défaut. Le proxy Vite et `.env.example` attendent le worker sur `8001`, alors que le Compose principal utilise `8000` comme port hôte de repli si `AI_WORKER_PORT` est absent.

Le parcours automatisé du **lot 9** est `Godot → récepteur IoT → MinIO + MQTT → Redis Streams → worker IA → Spring Boot → PostgreSQL / WebSocket → React`. Le consommateur télécharge le JPEG, analyse l’image et transmet la détection au backend avec l’`event_id` d’origine. Il acquitte le message après traitement, reprend les messages en attente et place les échecs définitifs dans une file dédiée. `POST /api/v1/analyze` permet aussi de soumettre un cliché directement au worker.

## 5. Démo pilote au Maârif avec OpenStreetMap et SUMO

Le rapport prévoit une carte interactive et cite un secteur urbain réel comme possibilité. **La zone pilote est le carrefour de la rue El Kadi Iass et de la rue des Landes au Maârif.** Le [scénario OpenStreetMap](simulation/sumo/scenarios/maarif/README.md) est disponible avec un réseau converti et cinq véhicules fictifs. Le [service SUMO](sumo-service/README.md) expose le réseau et les positions des véhicules, que la scène `maarif.tscn` utilise pour placer les voitures et la caméra.

| Composant | Fonction dans la démo Maârif |
| --- | --- |
| OpenStreetMap et Leaflet | Afficher la vraie géographie du secteur et placer les caméras sur la carte web. |
| SUMO et TraCI | Importer le réseau routier sélectionné, définir les routes et fournir la position et le cap des véhicules simulés ainsi que leur matricule fictif de référence. |
| Godot | Aligner la scène 3D avec le réseau SUMO, déplacer les modèles de voitures, afficher leurs plaques et capturer des images depuis des caméras virtuelles. |
| Worker IA et backend | Lire la plaque à partir du JPEG et appliquer le même traitement métier que dans le carrefour actuel. Le matricule de SUMO sert de vérité terrain pour évaluer l’OCR. |

La vérification historique a couvert SUMO, la liaison Godot, cinq passages caméra et leur stockage en JPEG. Après recadrage manuel, la [commande OCR de démo](ai-worker/maarif_demo.py) a lu quatre plaques exactement sur cinq et déclenché une alerte pour le signalement fictif. Le cinquième cas a été classé incertain sans alerte. Cette mesure précède l’entraînement des modèles finaux. Le prochain essai utilisera les captures entières via la chaîne automatisée du lot 9.

## 6. Prochaines étapes

1. **Démarrer le worker avec `./start-smartroad.sh`.** Le script vérifie l’accès de Docker à un GPU NVIDIA. Le worker privilégie CUDA et se replie sur CPU si le GPU ou le fournisseur CUDA ne peut pas être utilisé. Vérifier le fournisseur des modèles avec la commande du [guide de démarrage](README_DEV.md).
2. **Rejouer le parcours Maârif.** Faire passer deux véhicules fictifs devant la même caméra, dont un avec un signalement actif. Suivre chaque `event_id` depuis Godot jusqu’à React. Vérifier le cliché, l’alerte de correspondance, la décision de l’opérateur et la déduplication au rejeu.
3. **Mesurer les résultats sur les captures entières.** Comparer les lectures OCR à la vérité terrain SUMO, relever le taux de lecture exacte, le CER et la latence d’inférence avec le fournisseur utilisé, puis calibrer les seuils selon les résultats.

**Critère de réussite de la première démo.** Deux voitures aux plaques lisibles passent devant la même caméra. Les deux passages sont conservés avec leur capture, caméra, heure et résultat OCR. Seul le véhicule dont la plaque figure dans une fiche active déclenche une alerte de correspondance. L’opérateur retrouve le cliché et peut confirmer ou rejeter l’alerte. Un essai complémentaire avec une plaque partiellement masquée permet de vérifier la règle de faible confiance une fois celle-ci définie.

### 6.1 Lots de développement du backend

> **Règle obligatoire avant de coder :** avant toute implémentation (backend, frontend ou worker), consulter et respecter [SECURITE.md](SECURITE.md) (aucune clé sensible en dur — tout passe par `.env`, liste blanche stricte des rôles via l’enum `SmartRoadRole`, interdiction de `any` en TypeScript et des wildcards/maps non typés `Collection<?>` / `Map<String, Object>` en Java, règles Python strictes, puis audit de conformité avant validation) ainsi que [CLEAN_CODE.md](CLEAN_CODE.md) (SOLID, architecture en couches, DTOs `record`, design patterns Strategy/State/Idempotency/Adapter et zéro code spaghetti).

Le bilan historique des **lots 0 à 8** rapporte **217/217 tests Maven**, **86 tests Python réussis sur 90** (4 ignorés), une compilation React réussie et aucune violation relevée lors de l’audit. Le lot 9 est documenté dans la section suivante.

| Lot | À coder | Critère de validation |
| --- | --- | --- |
| **0. Identité Keycloak — ✅ Validé** | Realm [`smartroad`](infra/keycloak/smartroad-realm.json) importé dans Keycloak (`:8180`). React relié au client public `smartroad-web` avec PKCE `S256` et enum `SmartRoadRole`. Spring Security configuré en OAuth2 Resource Server validant l’émetteur, l’audience `smartroad-api` et la liste blanche `SmartRoadRole`, avec `/api/v1/internal/**` réservé à `DETECTION_WRITE`. | Validé par 9/9 tests (`KeycloakSecurityTest`), build TypeScript strict sans `any`, audit [SECURITE.md](SECURITE.md) (0 violation) et connexion réelle `admin_pfa` vérifiée sur `GET /api/v1/me`. |
| **1. Première détection et première alerte — ✅ Validé** | Entités JPA (`Camera`, `Signalement`, `Detection`, `Alerte`), enums métier, repositories, `PlateNormalizer`, DTOs `record`, `GlobalExceptionHandler`, `DetectionPersistenceService` / `DetectionIngestionService` (transaction + idempotence `event_id`) et `POST /api/v1/internal/detections` réservé à `DETECTION_WRITE`. | Validé par 31/31 tests `mvn test`, audit [SECURITE.md](SECURITE.md) + [CLEAN_CODE.md](CLEAN_CODE.md) (0 violation) et tests réels Postman (`48021\|ب\|6` → `201` + alerte `VEHICLE_MATCH`, rejeu → `200` `duplicate: true`, `71463\|ب\|6` → `201` sans alerte, `404`/`400`/`401`/`403`). |
| **2. Profils applicatifs et registre des signalements — ✅ Validé** | `Utilisateur`, `CurrentUserService`, `AuditLogService`, API CRUD + clôture `/api/v1/signalements/**` (`REPORT_MANAGER`/`ADMIN` écriture, `OPERATOR` lecture), unicité active, upload photo référence MinIO (`POST /api/v1/signalements/photo`) et UI React `SignalementsPanel` + `SignalementFormModal`. | Validé par `SignalementTransitionTest`, `SignalementServiceTest`, `SignalementAlertLifecycleTest` (création → `VEHICLE_MATCH` → clôture → 0 alerte) et `SignalementControllerTest`, correction `CAST(:matricule AS string)` PostgreSQL 18 + tests directs React. |
| **3. Supervision et décisions — ✅ Validé** | `AuditLog`, State/Transition Guard sur `Alerte` (`NEW → UNDER_REVIEW → CONFIRMED/DISMISSED`), Strategy/Rule Pattern (`ATTRIBUTE_MISMATCH`, `VEHICLE_MATCH`, `LOW_CONFIDENCE`), `AlertController` (`/api/v1/alerts/**` réservé à `OPERATOR`/`ADMIN`) et modale React `AlertDecisionModal`. | Validé par `AlerteTransitionTest`, `AlertEvaluationServiceTest`, `AlertSupervisionServiceTest`, `AlertControllerTest` et arbitrage en direct depuis React (`http://localhost:5173`). |
| **4. Caméras, médias et temps réel — ✅ Validé** | API `/api/v1/cameras/**`, Adapter Pattern MinIO (`MediaStoragePort` / `MinioMediaStorageAdapter`, URL présignées `/capture-url` et `/photo-url`), WebSocket STOMP authentifié par JWT (`/ws` → `/topic/alerts`, `AFTER_COMMIT`), carte Leaflet Maârif (`CameraMap`) et flux temps réel React (`AlertsLivePanel`, `CaptureModal`). | Validé par 59 nouveaux tests backend, build React strict sans `any`, carte Maârif + badge WebSocket `Connecté` vérifiés en direct. |
| **5. Intégration du worker et livraison — ✅ Validé** | Historique filtrable (`GET /api/v1/detections`), statistiques (`GET /api/v1/stats/overview`), pilotage simulation (`SimulationRun`, `/api/v1/simulation/**` réservé `ADMIN`), client Python sécurisé (`ai-worker/app/backend_client.py` + `maarif_demo.py --send-to-backend`), et onglets React complets (`Supervision`, `Signalements`, `Historique & Stats`, `Simulation`). | Validé par **199/199 tests `mvn test`**, **19 tests Python `unittest`**, **`npm run build` OK**, audit full-stack 0 violation et collections Postman (`docs/postman/`). |

### 6.2 Lots IA, modèles entraînés (véhicule, marque/modèle, plaque) et pont IoT

Pour valoriser le PFA avec un vrai pipeline Deep Learning multi-modèles sur CPU tout en avançant par étapes testables (règles [SECURITE.md](SECURITE.md) et [CLEAN_CODE.md](CLEAN_CODE.md) toujours obligatoires) :

| Lot | Branche | Réalisation | Vérifications |
| --- | --- | --- | --- |
| **6. Extension Marque/Modèle IA (Backend + Frontend) — ✅ Validé** | `feat/lot-6-marque-modele-ia` | Migration Flyway `V2__add_detection_make_model.sql` (`marque_ia`, `modele_ia`, `confiance_marque` sur `detections`). Support optionnel rétrocompatible dans `Detection`, `DetectionIngestionRequest`, `AlertEvaluationService` (`ATTRIBUTE_MISMATCH` étendu à marque/modèle), `ai-worker/app/backend_client.py` et affichage React (`AlertDecisionModal`, `HistoryStatsPanel`). | Validé par **217/217 tests `mvn test`**, **20 tests Python `unittest`**, **`npm run build` OK** et audit full-stack 0 violation. |
| **7. Moteur d’inférence IA (`ai-worker/app/`) — ✅ Validé** | `feat/lot-7-ai-inference-engine` | `models.py`, `config.py`, `detector.py` (YOLO11n ONNX véhicule + plaque, fallback OpenCV), `vehicle_classifier.py` (YOLO11n-cls ONNX marque/modèle + labels), `color_estimator.py` (HSV), `ocr_engine.py` (RapidOCR autonome), `minio_storage.py`, `pipeline.py` et endpoint `POST /api/v1/analyze` (dépôt MinIO + inférence + envoi backend) + durcissement sécurité Python (`SECURITE.md`). | Validé par **63 tests Python `unittest`** (0 échec, 0 erreur) et boucle Audit → Correction → Revérification **CONFORME** (0 violation `SECURITE.md` / `CLEAN_CODE.md`). |
| **8. Kit d’entraînement & export ONNX (`ai-worker/training/`) — ✅ Validé** | `feat/lot-8-ai-training-models` | `common.py` (confinement `Path.resolve()`, écritures atomiques, `yaml.safe_load`, export ONNX `nms=False`/`opset=17`), `export_vehicle_detector.py`, `train_plate_detector.py`, `train_vehicle_classifier.py`, `dataset_tools.py`, `evaluate_pipeline.py` (`mAP@0.5`, Top-1, OCR/CER, latence CPU, rapport JSON/Markdown), `requirements-training.txt` et `README.md`. | Validé par **90 tests Python `unittest`** (dont **27/27 nouveaux tests Lot 8**, 0 échec, 0 erreur) et audit **CONFORME** (0 violation `SECURITE.md` / `CLEAN_CODE.md`). |
| **9. Pont temps réel Godot → MinIO / Redis Streams → worker IA — ✅ Terminé** | `feat/lot-9-iot-minio-redis-bridge` (`31e6a05`) | Dépôt JPEG dans MinIO côté récepteur, publication MQTT avec `s3_key`, pont MQTT → Redis Streams, consommation par groupe avec `XREADGROUP`, `XACK` et `XAUTOCLAIM`, transmission de la détection au backend et câblage dans Compose. | Suites ciblées relancées le 8 décembre : **24 réussis, 5 ignorés** faute de FastAPI sur l’hôte. Elles couvrent notamment la reprise, les échecs définitifs et la conservation de l’`event_id`. Le parcours complet Godot → React avec les modèles entraînés reste à rejouer. |

### 6.3 Entraînement, export et installation des modèles — terminés

Le [notebook Colab principal](colab_training/SmartRoad_Colab_Training.ipynb) et le [notebook Colab lettres arabes](colab_training/SmartRoad_Arabic_Letter_Colab.ipynb) ont produit les artefacts ONNX installés dans [ai-worker/models/](ai-worker/models/).

| Modèle | Résultat | Fichiers installés |
| --- | --- | --- |
| Détecteur de véhicules | YOLO11n préentraîné, exporté en ONNX. | `vehicle_detector.onnx` |
| Détecteur de plaques | 40/40 époques. À la dernière époque, mAP50 de 99,92 % et mAP50–95 de 93,31 % sur l’ensemble de validation Colab. **14/14 (100 %)** sur les captures Maârif. | `plate_detector.onnx` |
| Classifieur marque/modèle | 25/25 époques sur GPU NVIDIA L4, 196 classes. Le meilleur checkpoint obtient 57,0 % en Top-1 et 84,3 % en Top-5 sur l’ensemble de validation Colab. | `vehicle_classifier.onnx`, `vehicle_classifier_labels.json` |
| Classifieur lettres arabes (plaques marocaines) | YOLO11n-cls (`imgsz=64`, 28 lettres arabes marocaines, `fliplr=0.0`, `auto_augment=None`), exporté en ONNX via `colab_training/smartroad_arabic_letter_onnx.zip`. Rejeu GPU sur 14 captures Maârif : **10/14 (71,4 %)** exactes (**3/3** `48021\|ب\|6`, **5/5** `ب`, **3/3** `ه`). | `arabic_letter_classifier.onnx`, `arabic_letter_classifier_labels.json` |

Le 8 décembre, après installation du pilote NVIDIA et du NVIDIA Container Toolkit, le build GPU a abouti. Les **quatre modèles ONNX** (`vehicle_detector`, `plate_detector`, `vehicle_classifier`, `arabic_letter_classifier`) sont confirmés actifs sur la T500 avec `CUDAExecutionProvider` (et `GET /health` expose les 4 booléens à `true` sans aucun secret). Sur les **14 captures réelles Maârif**, la latence moyenne en régime établi est de **261,5 ms**, les faux `BLEU` lorsque `vehicle is None` sont corrigés, la suite unitaire atteint **130/130 tests OK** dans `pfa-ai-worker` (1 ignoré Tesseract) et l'audit multi-agents `SECURITE.md` / `CLEAN_CODE.md` est **CONFORME**. Les détails complets et pistes d'affinage (`أ` et `د`) sont consignés dans [TESTS_ET_REMARQUES_MAARIF.md](docs/TESTS_ET_REMARQUES_MAARIF.md).

## 7. Sources et points de référence

- [Tests Maârif et remarques techniques (OCR & pipeline IA)](docs/TESTS_ET_REMARQUES_MAARIF.md) — mesures avant/après Solution 1 sur les 14 captures réelles, latences GPU et suivi des corrections.
- [Règles de sécurité et interdits](SECURITE.md) — document obligatoire à consulter avant toute écriture de code (clés `.env`, enum `SmartRoadRole`, typage strict sans `any`, checklist d’audit).
- [Guide Clean Code & Design Patterns](CLEAN_CODE.md) — principes SOLID, architecture en couches, patterns métier (DTO/Mapper, Strategy, State, Idempotency, Adapter) et règles anti-spaghetti.
- [Rapport PFA (PDF)](rapport/rapport_smart_road.pdf) et [source LaTeX](rapport/rapport_smart_road.tex) — chapitres 1 à 3, besoins BF1 à BF9, maquettes, règles métier et architecture cible.
- [Cadrage fonctionnel et technologique](rapport/AI_Smart_Road_Surveillance_Cadrage_Fonctionnel_Technologique.md) et [conception des diagrammes](rapport/Conception_Diagrammes_Activite_Package.md) — choix initiaux, rôles, flux et règles de reprise.
- [Guide d’environnement](ENVIRONNEMENT.md) et [démarrage de la pile de développement](README_DEV.md) — préparation des outils et démarrage des modules.
- [Guide du prototype IoT](iot/README.md), [scène Godot de surveillance](env/godot/simple_godot_car_simulation/scenes/main/surveillance.tscn), [README de la base Godot](env/godot/simple_godot_car_simulation/README.md) et [journal de développement Godot](env/godot/simple_godot_car_simulation/docs/work_log.md) — capture et simulation. Pour la scène de surveillance, suivre le `project.godot` du prototype local, qui lance `surveillance.tscn` et déclare la fonctionnalité moteur `4.7`. Le README de la base Godot décrit l’ancienne scène de conduite en 4.6.
- [Worker IA](ai-worker/app/main.py), [migration Flyway](backend/src/main/resources/db/migration/V1__init_schema.sql) et [écran React actuel](frontend/src/App.tsx) — état des modules côté application.
