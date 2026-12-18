# Kit d'entraînement & Export ONNX — AI Smart Road Surveillance

Ce répertoire regroupe les outils hors-ligne permettant de préparer les jeux de données, entraîner les modèles de détection/classification, exporter les poids au format **ONNX** (inférence CPU sans PyTorch dans le worker) et mesurer les performances du pipeline complet.

> **Important** : l'image Docker de `ai-worker` n'embarque pas PyTorch ni Ultralytics. Les scripts d'entraînement s'exécutent dans un environnement dédié (poste GPU local ou Google Colab), puis les fichiers `.onnx` et `vehicle_classifier_labels.json` produits sont copiés dans `ai-worker/models/`.

---

## 1. Installation (local ou Google Colab)

### En local (environnement virtuel dédié)

```bash
cd ai-worker
python3 -m venv .venv-training
source .venv-training/bin/activate
pip install --upgrade pip
pip install -r training/requirements-training.txt
```

### Sur Google Colab (GPU T4 / L4)

```bash
git clone <url-du-depot>
cd ai-smart-road-surveillance/ai-worker
pip install -r training/requirements-training.txt
```

---

## 2. Structure attendue des jeux de données

### A. Détection de plaques (format YOLO)

```text
datasets/plates/
├── data.yaml
├── images/
│   ├── train/
│   │   └── img_0001.jpg
│   └── val/
│       └── img_0100.jpg
└── labels/
    ├── train/
    │   └── img_0001.txt   # 0 cx cy w h (coordonnées normalisées)
    └── val/
        └── img_0100.txt
```

Classe unique attendue : `0: license_plate`.

### B. Classification Marque / Modèle (`ImageFolder`)

Chaque dossier de classe suit la convention `Marque_Modele` (ou `Marque__Modele`, converti en `Marque|Modele` dans le JSON) :

```text
datasets/vehicles_make_model/
├── train/
│   ├── Dacia_Logan/
│   ├── Dacia_Sandero/
│   ├── Peugeot_208/
│   └── Renault_Clio/
└── val/
    ├── Dacia_Logan/
    ├── Dacia_Sandero/
    ├── Peugeot_208/
    └── Renault_Clio/
```

---

## 3. Commandes principales

Toutes les commandes ci-dessous s'exécutent depuis `ai-worker/`.

### 3.1 Vérifier et découper un jeu de données (`dataset_tools.py`)

```bash
# Auditer un dataset YOLO de plaques (images, labels classe 0, coordonnées [0..1])
python3 -m training.dataset_tools audit-plates --dataset-dir datasets/plates

# Découper un dossier d'images classées en train/val/test (stratifié, reproductible)
python3 -m training.dataset_tools split-classifier \
  --source-dir datasets/vehicles_raw \
  --output-dir datasets/vehicles_make_model \
  --train-ratio 0.70 \
  --val-ratio 0.20 \
  --test-ratio 0.10 \
  --seed 42
```

### 3.2 Exporter le détecteur de véhicules pré-entraîné (`export_vehicle_detector.py`)

Exporte YOLO11n (classes COCO véhicule : `VOITURE`, `MOTO`, `BUS`, `CAMION`) vers `ai-worker/models/vehicle_detector.onnx` :

```bash
python3 -m training.export_vehicle_detector \
  --weights yolo11n.pt \
  --output-dir models \
  --imgsz 640
```

### 3.3 Entraîner et exporter le détecteur de plaques (`train_plate_detector.py`)

Fine-tuning YOLO11n sur le dataset de plaques marocaines/synthétiques puis export vers `ai-worker/models/plate_detector.onnx` :

```bash
python3 -m training.train_plate_detector \
  --data-yaml datasets/plates/data.yaml \
  --epochs 50 \
  --imgsz 640 \
  --batch 16 \
  --output-dir models
```

### 3.4 Entraîner et exporter le classifieur Marque / Modèle (`train_vehicle_classifier.py`)

Fine-tuning **YOLO11n-cls** (`yolo11n-cls.pt`, `imgsz=224`) puis export vers `ai-worker/models/vehicle_classifier.onnx` et `ai-worker/models/vehicle_classifier_labels.json` :

```bash
python3 -m training.train_vehicle_classifier \
  --dataset-dir datasets/vehicles_make_model \
  --epochs 40 \
  --batch 32 \
  --output-dir models
```

### 3.5 Évaluer hors-ligne le pipeline ONNX (`evaluate_pipeline.py`)

Exécute `InferencePipeline` sur CPU sans importer FastAPI ni PyTorch et génère les rapports JSON et Markdown prêts pour le rapport PFA :

```bash
python3 -m training.evaluate_pipeline \
  --manifest datasets/eval/manifest.json \
  --images-root datasets/eval/images \
  --models-dir models \
  --iou-threshold 0.50 \
  --vehicle-conf 0.35 \
  --plate-conf 0.35 \
  --classifier-conf 0.60 \
  --output-json reports/eval_report.json \
  --output-md reports/eval_report.md
```

---

## 4. Exemple de manifeste JSON (`evaluate_pipeline.py`)

Le manifeste accepte soit une liste JSON directe, soit un objet `{"samples": [...]}` :

```json
{
  "samples": [
    {
      "sample_id": "maarif-0001",
      "image_path": "maarif_0001.jpg",
      "camera_id": "cam-maarif-01",
      "expected_plate": "12345|أ|26",
      "expected_category": "VOITURE",
      "expected_marque": "Dacia",
      "expected_modele": "Logan",
      "expected_vehicle_bbox": [120, 90, 540, 410],
      "expected_plate_bbox": [265, 315, 395, 355]
    }
  ]
}
```

Les champs `expected_*` sont optionnels : seules les métriques disposant d'une vérité terrain sont agrégées. Les chemins `image_path` sont confinés dans `--images-root` (ou le répertoire du manifeste par défaut).

---

## 5. Rappels sécurité (`SECURITE.md`)

- **Poids non versionnés** : les fichiers `*.onnx` et `*.pt` sont ignorés par Git (seul `ai-worker/models/.gitkeep` est suivi). Ne jamais commiter de poids binaires ni de jeux de données volumineux.
- **Montage en lecture seule** : en production et dans Docker Compose, monter `ai-worker/models/` en lecture seule (`:ro`) dans le conteneur d'inférence.
- **Format ONNX privilégié en inférence** : le service `ai-worker` ne charge que des graphes `.onnx` et des fichiers `.json` validés (aucun chargement `pickle` / `.pt` à l'exécution).
- **Confinement des chemins** : tous les chemins de manifestes et d'images sont résolus et confinés via `Path.resolve()` pour bloquer toute traversée de répertoire (`..`).
- **Zéro secret** : aucune clé API, jeton ou mot de passe dans les scripts ou fichiers de configuration d'entraînement.
