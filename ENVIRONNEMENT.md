# AI Smart Road Surveillance — guide d’environnement

**Premier objectif : afficher une route 3D sur le poste Ubuntu du projet.** La section 1 suffit pour cette première séance. Les sections suivantes préparent les briques de la plateforme à mesure que leur développement commence. Le dépôt contient actuellement le cadrage et le rapport. La seule application déjà exécutable décrite ici est la démonstration du générateur de routes.

## 1. Installer Godot et ouvrir la première route

Godot est l’éditeur que tu installes pour ouvrir les scènes 3D. Le dépôt GitHub que nous allons cloner est **TheDuckCow/godot-road-generator**. Il fournit les routes, les intersections et une scène de démonstration. Ton équipe utilisera cette base pour ajouter les véhicules fictifs, les caméras et les capteurs du PFA.

Le poste utilise **Ubuntu 26.04 LTS, Linux x86_64**. La combinaison proposée est **Godot 4.5.1 Standard + Road Generator 0.9.4**. La démo utilise GDScript, fourni avec l’éditeur. Le générateur 0.9.4 cible Godot 4.4 et versions ultérieures. [Archive Godot 4.5.1](https://godotengine.org/download/archive/4.5.1-stable/) · [Version 0.9.4 du générateur](https://github.com/TheDuckCow/godot-road-generator/releases/tag/0.9.4)

1. Ouvre l’archive Godot ci-dessus et télécharge **Linux – x86_64**, édition **Standard**. Dans le gestionnaire de fichiers, extrais le ZIP dans un dossier que tu conserveras, par exemple `~/Applications/Godot-4.5.1/`.
2. Dans le dossier extrait, ouvre un terminal et lance les commandes ci-dessous. La première sortie doit commencer par `4.5.1.stable`. La dernière commande ouvre le gestionnaire de projets.

   ```bash
   chmod +x Godot_v4.5.1-stable_linux.x86_64
   ./Godot_v4.5.1-stable_linux.x86_64 --version
   ./Godot_v4.5.1-stable_linux.x86_64 --rendering-method gl_compatibility
   ```

3. Ouvre un terminal et récupère le dépôt du générateur à côté du dossier PFA. La commande git clone télécharge le projet. L’option --branch 0.9.4 sélectionne la version utilisée dans ce guide. La dernière commande doit afficher 0.9.4.

```bash
cd ~/Documents/Projet
git clone --branch 0.9.4 --depth 1 \
  https://github.com/TheDuckCow/godot-road-generator.git
git -C godot-road-generator describe --tags --exact-match
```

4. Dans le gestionnaire Godot, clique sur **Importer**, sélectionne le `project.godot` du dossier cloné `godot-road-generator` et ouvre le projet. Attends la fin de l’import des ressources. Appuie sur **F5** pour lancer le menu de démo, puis choisis **Museum**. **Résultat attendu :** une fenêtre de simulation affiche les exemples de routes. **F8** arrête la simulation. [Instructions du générateur](https://github.com/TheDuckCow/godot-road-generator/tree/0.9.4)
5. Si l’éditeur ou la scène échoue au démarrage avec une erreur Vulkan, ouvre un terminal dans le dossier qui contient `project.godot` et lance directement l’éditeur en mode Compatibility. Adapte le chemin si tu as extrait Godot ailleurs.

   ```bash
   ~/Applications/Godot-4.5.1/Godot_v4.5.1-stable_linux.x86_64 --editor --path . --rendering-method gl_compatibility
   ```

### Intégrer les routes dans le PFA

Dans le gestionnaire Godot, clique sur **Créer**, nomme le projet **Smart Road Surveillance**, choisis le chemin exact `~/Documents/Projet/PFA/simulation` et le moteur de rendu **Compatibility**. Après la création, ouvre un terminal et copie le module de routes avec sa licence.

```bash
cd ~/Documents/Projet/PFA/simulation
mkdir -p addons
cp -R ../../godot-road-generator/addons/road-generator addons/
cp ../../godot-road-generator/LICENSE addons/road-generator/LICENSE
```

Retourne dans l’éditeur du PFA, ouvre **Projet → Paramètres du projet → Extensions (Plugins)** et active **Road Generator**. Dans une scène 3D, ouvre **Ajouter un nœud** et recherche **RoadManager**. Sa présence confirme que l’extension est chargée. Les scènes que tu crées dans `PFA/simulation` appartiennent à ton projet. Tu peux rouvrir le projet voisin `godot-road-generator` pour consulter ses exemples.

## 2. Versions de référence

Le cadrage fixe Python 3.12, Java 21, Spring Boot 3.5.x et le candidat YOLOv12. Le tableau propose les autres versions pour le développement. Une famille telle que `18.x` autorise les correctifs de cette famille. Les versions exactes résolues seront à conserver dans les fichiers de dépendances des modules lors de leur création. [Cadrage du projet](./AI_Smart_Road_Surveillance_Cadrage_Fonctionnel_Technologique.md)

| Composant | Version de départ | Utilisation |
|---|---|---|
| Godot Standard / Road Generator | 4.5.1 / 0.9.4 | Éditeur et routes 3D |
| GDScript, Camera3D, Area3D | Fournis avec Godot 4.5.1 | Trajectoires, prises de vue et détection du passage |
| Python / FastAPI / Uvicorn | 3.12.x / 0.116.1 / 0.35.0 | Service HTTP de traitement des captures |
| PyTorch / torchvision | 2.7.1 / 0.22.1 | Détection sur CPU local |
| YOLO12 / Ultralytics | Architecture v12, variante n proposée / 8.3.200 | Premier essai de détection. Les poids spécialisés pour les plaques restent à entraîner |
| OpenCV | 4.11.0.86 (paquet opencv-python) | Lecture et recadrage des images |
| PaddleOCR / PaddlePaddle | 3.2.0 / 3.2.2 | OCR et moteur de calcul sur CPU |
| NVIDIA CUDA / cuDNN | 12.6 / 9.x, dépendances de la distribution PyTorch cu126 | Entraînement ultérieur sur machine NVIDIA |
| CVAT | 2.40.0 | Annotation des captures |
| Java / Maven / Spring Boot | JDK 21 / 3.9.12 / 3.5.16 | Backend métier |
| Spring Web, Security, Data JPA, WebSocket, Spring Integration MQTT | Versions gérées par Spring Boot 3.5.16 | HTTP, sécurité, persistance et événements |
| Hibernate ORM, Jakarta Validation, pilote JDBC PostgreSQL | Versions gérées par Spring Boot 3.5.16 | Mapping, validation et accès SQL |
| JWT / BCrypt | RFC 7519 / implémentation de Spring Security gérée par Boot | Jetons et hachage |
| PostgreSQL / stockage des images | 18.x / volume de fichiers | Métadonnées en base, captures sur disque |
| MQTT / Eclipse Mosquitto | 3.1.1 / 2.0.22 | Événements et commandes de simulation |
| Node.js / npm / Vite | 24.x LTS / 11.x / 7.x | Outils du tableau de bord |
| React / React DOM / TypeScript | 19.x / 19.x / 5.9.x | Interface de supervision |
| Tailwind CSS / Recharts | 4.x / 3.x | Styles et graphiques |
| HTTP REST / WebSocket | HTTP/1.1 / RFC 6455 (version 13) | API et notifications, client WebSocket intégré au navigateur |
| Docker Engine / Compose | 29.x / 2.40.x | Services locaux et volumes |
| Git / GitHub | Git 2.53.x / service en ligne | Gestion des sources |

## 3. Préparer le service IA sur CPU

La Radeon Vega du poste sert à l’affichage. Pour les premiers essais d’inférence, utilise les distributions CPU. Les commandes suivantes partent de la racine du PFA. L’outil uv installe Python 3.12 dans l’espace utilisateur. Deux environnements isolent les dépendances natives de détection et d’OCR pendant leurs essais.

```bash
sudo apt update
sudo apt install pipx libgl1 libglib2.0-0t64
pipx install uv
export PATH="$HOME/.local/bin:$PATH"
uv python install 3.12
uv venv --python 3.12 .venv-ia
uv pip install --python .venv-ia/bin/python --index-url https://download.pytorch.org/whl/cpu torch==2.7.1 torchvision==0.22.1
uv pip install --python .venv-ia/bin/python ultralytics==8.3.200 opencv-python==4.11.0.86 fastapi==0.116.1 uvicorn==0.35.0
.venv-ia/bin/python -c "import torch, cv2, fastapi; from ultralytics import YOLO; print(torch.__version__, cv2.__version__, fastapi.__version__)"
uv venv --python 3.12 .venv-ocr
uv pip install --python .venv-ocr/bin/python paddlepaddle==3.2.2 paddleocr==3.2.0
.venv-ocr/bin/python -c "import paddle; from paddleocr import PaddleOCR; paddle.utils.run_check()"
```

Le premier contrôle doit afficher les versions de Torch, OpenCV et FastAPI. Le second doit confirmer le fonctionnement de PaddlePaddle. Pour tester le détecteur avec Internet, exécute `.venv-ia/bin/yolo predict model=yolo12n.pt source=/chemin/vers/capture.png device=cpu` en remplaçant le chemin par une capture réelle de la simulation. Le premier lancement télécharge les poids génériques. [Versions PyTorch](https://pytorch.org/get-started/previous-versions/) · [Modèles YOLO12](https://docs.ultralytics.com/models/yolo12/) · [PaddlePaddle 3.2.2](https://pypi.org/project/paddlepaddle/3.2.2/)

Pour l’entraînement distant, vérifie le GPU avec `nvidia-smi` puis installe le couple Torch/torchvision du tableau dans un environnement séparé, avec l’index PyTorch `https://download.pytorch.org/whl/cu126`. Vérifie avec `python -c "import torch; print(torch.cuda.is_available(), torch.version.cuda, torch.backends.cudnn.version())"`. Le premier résultat attendu est `True`.

## 4. Préparer les services locaux

Sur Ubuntu, les paquets suivants fournissent le moteur Docker et la commande Compose. Pour tester PostgreSQL et MQTT seuls, les clients inclus dans leurs images suffisent.

```bash
sudo apt install docker.io docker-compose-v2
sudo systemctl enable --now docker
sudo docker version
sudo docker compose version
```

Pour démarrer les deux services, crée un dossier `infra` dans le projet. Enregistre le bloc suivant dans `infra/compose.yaml`.

```yaml
services:
  db:
    image: postgres:18
    environment:
      POSTGRES_DB: smartroad
      POSTGRES_USER: smartroad
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?Définir le mot de passe local}
    ports:
      - "127.0.0.1:5432:5432"
    volumes:
      - donnees_pg:/var/lib/postgresql
  mqtt:
    image: eclipse-mosquitto:2.0.22
    ports:
      - "127.0.0.1:1883:1883"
    volumes:
      - ./mosquitto.conf:/mosquitto/config/mosquitto.conf:ro
volumes:
  donnees_pg:
```

Dans `infra/mosquitto.conf`, écris ces deux lignes pour le test MQTT local.

```text
listener 1883
allow_anonymous true
```

Depuis `infra/`, saisis le mot de passe choisi pour la base. Garde-le pour la connexion JDBC du backend. Le volume conserve la base entre deux démarrages.

```bash
read -rsp 'Mot de passe PostgreSQL local : ' POSTGRES_PASSWORD
echo
export POSTGRES_PASSWORD
sudo --preserve-env=POSTGRES_PASSWORD docker compose up -d
sudo --preserve-env=POSTGRES_PASSWORD docker compose exec db pg_isready -U smartroad -d smartroad
sudo --preserve-env=POSTGRES_PASSWORD docker compose exec mqtt mosquitto_pub -t smartroad/test -m passage -r
sudo --preserve-env=POSTGRES_PASSWORD docker compose exec mqtt mosquitto_sub -t smartroad/test -C 1 -W 5
```

Résultats attendus : PostgreSQL affiche `accepting connections` et l’abonné MQTT reçoit `passage`. Si PostgreSQL termine son initialisation, relance le contrôle après quelques secondes. Pour arrêter les services, utilise `sudo --preserve-env=POSTGRES_PASSWORD docker compose down` dans le même terminal.

## 5. Préparer le backend, le tableau de bord et l’annotation

- **Backend.** Installe les outils avec `sudo apt install openjdk-21-jdk maven`. Vérifie `mvn -v` et la ligne Java 21. À la création du module Maven, utilise le parent `org.springframework.boot:spring-boot-starter-parent:3.5.16` et la propriété `java.version` égale à `21`. Ajoute les starters Web, Security, OAuth2 Resource Server (JWT), Data JPA, Validation et WebSocket, puis `spring-integration-mqtt` et le pilote `postgresql`. Depuis le poste, la base répond sur `jdbc:postgresql://127.0.0.1:5432/smartroad`. Une fois le module créé et configuré, lance `mvn spring-boot:run` dans son dossier. [Dépendances gérées par Spring Boot](https://docs.spring.io/spring-boot/3.5/appendix/dependency-versions/coordinates.html)
- **Frontend.** Vérifie `node -v` et `npm -v` (24.x et 11.x sur ce poste). Pour initialiser le module, lance `npm create vite@7 frontend -- --template react-ts` depuis la racine, puis `cd frontend`, `npm install` et `npm install recharts@3 react-is@19 tailwindcss@4 @tailwindcss/vite@4`. Pour activer Tailwind, ajoute `tailwindcss()` importé depuis `@tailwindcss/vite` aux plugins de Vite et `@import "tailwindcss";` dans la feuille CSS principale. Lance `npm run dev` et ouvre l’adresse affichée. Conserve `package-lock.json` pour que les autres postes puissent exécuter `npm ci`. [Installation Vite](https://vite.dev/guide/) · [Tailwind pour Vite](https://tailwindcss.com/docs/installation/using-vite)
- **Annotation.** Quand les premières captures sont disponibles, récupère le dépôt CVAT avec `git clone --branch v2.40.0 --depth 1 https://github.com/cvat-ai/cvat.git`. Depuis le dossier `cvat`, lance `sudo docker compose up -d`, puis `sudo docker exec -it cvat_server bash -ic 'python3 ~/manage.py createsuperuser'`. Ouvre `http://localhost:8080`, connecte-toi et crée une tâche avec une capture fictive. CVAT et Spring Boot utilisent habituellement le port 8080. Si les deux tournent ensemble, lance Spring avec `SERVER_PORT=8081 mvn spring-boot:run`. [Guide CVAT](https://docs.cvat.ai/docs/administration/basics/installation/)

**Premier test d’intégration à réaliser après développement des modules.** Fais passer un véhicule devant la caméra, associe un même identifiant à l’événement MQTT et à l’image envoyée à FastAPI, puis vérifie que le backend enregistre en base la détection correspondant à cette capture. Ce test relie les contrôles individuels à l’objectif du PFA.
