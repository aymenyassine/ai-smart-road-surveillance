# Guide Clean Code & Design Patterns — AI Smart Road Surveillance

Ce document complète [SECURITE.md](SECURITE.md) et définit les règles d'architecture, de lisibilité et de **design patterns** à respecter avant et pendant toute écriture de code (Backend Spring Boot, Frontend React/TypeScript, Worker Python) afin d'éviter le code spaghetti et de garder une base maintenable jusqu'à la soutenance et au-delà.

---

## 1. Principes fondamentaux (anti-code spaghetti)

1. **SRP (Single Responsibility Principle)** : une classe, un composant ou une fonction ne fait **qu'une seule chose**.
   - Un contrôleur reçoit la requête HTTP, valide le DTO et délègue au service.
   - Un service orchestre la logique métier et les transactions.
   - Un repository gère uniquement l'accès aux données.
2. **Guard Clauses (retours anticipés)** : préférer les `if (...) return;` en début de méthode plutôt que des `if / else` imbriqués sur plusieurs niveaux (maximum 2 niveaux d'imbrication).
3. **Fonctions courtes et noms explicites** :
   - Viser des méthodes courtes (< 30 lignes) et des composants React lisibles (< 150 lignes).
   - Nommer les variables, méthodes et types selon le domaine métier (`normalizePlate`, `AlertType.VEHICLE_MATCH`, `closeSignalement`), jamais par abréviations obscures (`procData`, `tmp`, `mgr2`).
4. **DRY (Don't Repeat Yourself)** : centraliser toute règle partagée (ex. normalisation de matricule dans un composant `PlateNormalizer`, jamais recopiée dans plusieurs services).
5. **KISS & YAGNI** : écrire le code le plus simple qui répond exactement au besoin du lot en cours, sans abstractions inutiles.
6. **Zéro chaîne magique / nombre magique** : tous les statuts, types d'alerte, rôles et seuils passent par des `enum` ou des `@ConfigurationProperties`.

---

## 2. Architecture propre

### Backend — Spring Boot 3.5 / Java 21
Organisation par couches claires (et par module métier dès que le nombre de classes grandit) :

```text
com.smartroad/
├── config/          # Configuration technique (SecurityConfig, MinioConfig, WebSocketConfig)
├── security/        # SmartRoadRole, validators JWT, convertisseurs
├── exception/       # Exceptions métier + GlobalExceptionHandler (@RestControllerAdvice)
├── domain/          # Entités JPA et enums métier (AlertStatus, AlertType, SignalementStatus)
├── dto/             # Java records immuables pour requêtes (@Valid) et réponses
├── mapper/          # Conversion explicite Entity <-> DTO
├── repository/      # Interfaces Spring Data JPA
├── service/         # Logique métier, règles d'alerte, normalisation, @Transactional
└── controller/      # Endpoints REST fins (aucune logique métier)
```

Règles backend obligatoires :
- **Injection par constructeur uniquement** (`private final ...`), jamais `@Autowired` sur champ.
- **Jamais d'entité JPA exposée directement** en entrée ou sortie d'un contrôleur : toujours passer par un `record` DTO.
- **Validation déclarative** avec Jakarta Validation (`@Valid`, `@NotBlank`, `@DecimalMin`, etc.) sur les DTOs d'entrée.
- **Gestion centralisée des erreurs** via `@RestControllerAdvice` : les contrôleurs ne contiennent pas de `try/catch` répétitifs.
- **Transactions explicites** au niveau `service` (`@Transactional` en écriture, `@Transactional(readOnly = true)` en lecture).

### Frontend — React 19 / TypeScript
Organisation par responsabilité :

```text
frontend/src/
├── auth/            # Keycloak PKCE, AuthContext, enum SmartRoadRole
├── lib/             # Client Axios typé (api.ts), utilitaires purs
├── api/             # Fonctions d'appel API typées par domaine (alerts.ts, signalements.ts)
├── hooks/           # Hooks métier React Query (useAlerts, useSignalements)
├── components/      # Composants UI réutilisables et sans appel HTTP direct
└── pages/           # Pages applicatives assemblant hooks et composants
```

Règles frontend obligatoires :
- **Séparer l'UI des appels réseau** : les composants n'appellent pas `axios` directement ; ils utilisent des hooks dédiés (`useQuery` / `useMutation`) adossés à `src/api/`.
- **Types et enums alignés sur le backend** (ex. `SmartRoadRole`, `AlertStatus`, `AlertType`).
- **Composants découpés** dès qu'un bloc dépasse ~150 lignes ou mélange plusieurs responsabilités (ex. tableau + modale + formulaire séparés).

---

## 3. Design Patterns à appliquer dans le projet

| Pattern | Où l'appliquer | Pourquoi |
| --- | --- | --- |
| **DTO + Mapper** | Tous les contrôleurs REST | Découple le contrat API du schéma PostgreSQL/JPA et évite toute fuite de champs sensibles. |
| **Repository** | `repository/*Repository.java` | Isole les requêtes PostgreSQL et facilite les tests unitaires/intégration. |
| **Strategy / Rule** | Évaluation des alertes (`VEHICLE_MATCH`, `ATTRIBUTE_MISMATCH`, `LOW_CONFIDENCE`) | Évite un énorme bloc `if/else` illisible ; chaque règle est testable isolément. |
| **State / Transition Guard** | Cycle des alertes (`NEW → UNDER_REVIEW → CONFIRMED \| DISMISSED`) | Encapsule les transitions autorisées dans le domaine et empêche les états incohérents. |
| **Idempotency** | Ingestion `POST /api/v1/internal/detections` via `event_id` | Garantit qu'un rejeu réseau/Redis ne crée jamais de doublon de détection ou d'alerte. |
| **Adapter / Port** | Accès MinIO, MQTT, Keycloak | Isole les SDK externes derrière une interface interne simple à mocker en test. |
| **Provider + Custom Hooks** | React (`AuthProvider`, `useAuth`, `useAlerts`) | Partage l'état transversal sans *prop drilling* et garde les composants légers. |

### Pipeline OCR et worker Redis

- Garder la stratégie de lecture dans `InferencePipeline`. Après un résultat vide, le pipeline peut faire un seul nouvel essai sur une image de travail agrandie et contrastée avant de transmettre le résultat final.
- Confier au worker Redis la planification des captures, la reprise des entrées et leur acquittement. Les entrées déjà actives sont exclues de la reprise locale.
- Garder les instances RapidOCR propres à chaque fil de traitement. Synchroniser l'initialisation des sessions ONNX partagées et limiter le nombre de captures actives à quatre par worker par défaut.

---

## 4. Anti-patterns interdits

- **Fat Controller / God Service** : contrôleur contenant des calculs métier ou service de 600 lignes faisant tout.
- **Chaînes et statuts en dur** : `"CONFIRMED"`, `"VEHICLE_MATCH"`, `"OPERATOR"` dispersés au lieu d'enums.
- **Imbrications profondes** : cascades de `if / else / try / for` rendant le flux illisible.
- **Code mort** : blocs commentés, imports inutilisés, variables non lues, anciens fichiers obsolètes laissés dans le repo.
- **Exceptions avalées** : `catch (Exception e) {}` silencieux sans traitement ni journalisation propre.
- **Couplage fort aux librairies externes** dans la logique métier (ex. manipuler directement les objets SDK MinIO dans un contrôleur).

---

## 5. Checklist Clean Code avant validation d'un lot

1. Chaque classe/composant a une responsabilité unique et une taille raisonnable.
2. Aucune entité JPA ni `Map<String, Object>` exposée dans les contrôleurs ; tous les DTOs sont des `record` typés.
3. Tous les rôles, statuts et types métier utilisent des `enum` partagés/alignés backend ↔ frontend.
4. La logique métier est couverte par des tests unitaires et/ou d'intégration (`mvn test`).
5. Les vérifications de [SECURITE.md](SECURITE.md) sont passées avec 0 violation.
