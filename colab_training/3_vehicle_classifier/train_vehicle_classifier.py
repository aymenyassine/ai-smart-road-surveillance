"""Entraînement autonome du classifieur Marque/Modèle (YOLO11n-cls -> vehicle_classifier.onnx).

Place tes dossiers de classes dans ./dataset/train/ et ./dataset/val/
(ou dans ./dataset/raw_images/ puis lance `python3 prepare_split.py`) :

    dataset/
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

Exécution sur Google Colab (GPU T4) :
    pip install -r ../requirements.txt
    python3 train_vehicle_classifier.py --epochs 40 --device 0

Produit dans ./output/ :
    - vehicle_classifier.onnx
    - vehicle_classifier_labels.json  ({"0": "Dacia|Logan", ...})
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import tempfile
from pathlib import Path
from typing import Sequence

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_DATASET_DIR = BASE_DIR / "dataset"
DEFAULT_OUTPUT_DIR = BASE_DIR / "output"
DEFAULT_RUNS_DIR = BASE_DIR / "runs"
ALLOWED_IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
SUPPORTED_WEIGHTS = frozenset({"yolo11n-cls.pt", "yolo11s-cls.pt"})
MAX_FIELD_LENGTH = 64


def resolve_confined_path(base_dir: Path, relative_name: str) -> Path:
    cleaned = relative_name.strip()
    if not cleaned or "\x00" in cleaned:
        raise ValueError("Nom de fichier invalide.")
    resolved_base = base_dir.resolve()
    resolved_target = (resolved_base / cleaned).resolve()
    if not resolved_target.is_relative_to(resolved_base):
        raise ValueError(f"Chemin hors du dossier autorisé : {relative_name}")
    return resolved_target


MULTI_WORD_BRANDS = (
    "AM General",
    "Alfa Romeo",
    "Aston Martin",
    "Land Rover",
)


def parse_make_model_folder(folder_name: str) -> tuple[str, str]:
    """Convertit 'Dacia_Sandero' ou 'Mercedes-Benz C-Class Sedan 2012' en ('Marque', 'Modele')."""
    cleaned = " ".join(folder_name.strip().split())
    if not cleaned or cleaned in {".", ".."} or "/" in cleaned or "\\" in cleaned:
        raise ValueError(f"Nom de dossier invalide : {folder_name}")

    raw_make: str | None = None
    raw_model: str | None = None

    for separator in ("__", "|"):
        if separator in cleaned:
            raw_make, raw_model = cleaned.split(separator, 1)
            break

    if raw_make is None and " " in cleaned:
        for brand in MULTI_WORD_BRANDS:
            prefix = f"{brand} "
            if cleaned.lower().startswith(prefix.lower()):
                raw_make = cleaned[: len(brand)]
                raw_model = cleaned[len(prefix) :]
                break
        if raw_make is None:
            raw_make, raw_model = cleaned.split(" ", 1)

    if raw_make is None:
        for separator in ("_", "-"):
            if separator in cleaned:
                raw_make, raw_model = cleaned.split(separator, 1)
                break

    if raw_make is None or raw_model is None:
        raise ValueError(
            f"Le dossier '{folder_name}' doit séparer Marque et Modèle (ex: Dacia_Sandero ou Audi S4)."
        )

    marque = " ".join(raw_make.replace("_", " ").split())
    modele = " ".join(raw_model.replace("_", " ").split())
    if not marque or not modele or "|" in marque or "|" in modele:
        raise ValueError(f"Marque ou modèle invalide pour le dossier : {folder_name}")
    if len(marque) > MAX_FIELD_LENGTH or len(modele) > MAX_FIELD_LENGTH:
        raise ValueError(f"Marque ou modèle dépasse 64 caractères : {folder_name}")
    return marque, modele


def scan_dataset(dataset_dir: Path) -> tuple[dict[str, str], dict[str, int], dict[str, int]]:
    """Vérifie train/ et val/ et construit le mapping {"0": "Marque|Modele", ...}."""
    resolved_dataset = dataset_dir.expanduser().resolve()
    train_dir = resolve_confined_path(resolved_dataset, "train")
    val_dir = resolve_confined_path(resolved_dataset, "val")
    if not train_dir.is_dir() or not val_dir.is_dir():
        raise FileNotFoundError(
            f"Les dossiers {train_dir} et {val_dir} doivent exister "
            "(lance d'abord prepare_split.py si tes photos sont dans dataset/raw_images/)."
        )

    train_classes = sorted(
        d.name for d in train_dir.iterdir() if d.is_dir() and not d.name.startswith(".")
    )
    val_classes = sorted(
        d.name for d in val_dir.iterdir() if d.is_dir() and not d.name.startswith(".")
    )
    if len(train_classes) < 2:
        raise ValueError(
            f"Dataset vide ou insuffisant : au moins 2 classes requises dans {train_dir}."
        )
    if train_classes != val_classes:
        raise ValueError(
            f"Les dossiers de classes diffèrent entre train ({train_classes}) et val ({val_classes})."
        )

    labels_map: dict[str, str] = {}
    seen_canonical: set[str] = set()
    train_counts: dict[str, int] = {}
    val_counts: dict[str, int] = {}

    for idx, folder_name in enumerate(train_classes):
        marque, modele = parse_make_model_folder(folder_name)
        canonical = f"{marque}|{modele}"
        if canonical in seen_canonical:
            raise ValueError(f"Doublon de classe détecté : {canonical}")
        seen_canonical.add(canonical)

        n_train = sum(
            1
            for f in (train_dir / folder_name).iterdir()
            if f.is_file() and f.suffix.lower() in ALLOWED_IMAGE_SUFFIXES
        )
        n_val = sum(
            1
            for f in (val_dir / folder_name).iterdir()
            if f.is_file() and f.suffix.lower() in ALLOWED_IMAGE_SUFFIXES
        )
        if n_train == 0 or n_val == 0:
            raise ValueError(
                f"La classe '{folder_name}' n'a pas assez d'images (train={n_train}, val={n_val})."
            )

        labels_map[str(idx)] = canonical
        train_counts[folder_name] = n_train
        val_counts[folder_name] = n_val

    return labels_map, train_counts, val_counts


def copy_atomic(source: Path, destination: Path) -> str:
    destination.parent.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    fd, tmp_name = tempfile.mkstemp(dir=destination.parent, suffix=".tmp")
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as out_file, source.open("rb") as in_file:
            while True:
                chunk = in_file.read(65536)
                if not chunk:
                    break
                digest.update(chunk)
                out_file.write(chunk)
            out_file.flush()
            os.fsync(out_file.fileno())
        os.replace(tmp_path, destination)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise
    return digest.hexdigest()


def write_json_atomic(destination: Path, payload: dict[str, object]) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    encoded = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    fd, tmp_name = tempfile.mkstemp(dir=destination.parent, suffix=".tmp")
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(encoded)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_path, destination)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def resolve_weights(weights_arg: str) -> str:
    candidate = weights_arg.strip()
    if candidate in SUPPORTED_WEIGHTS and not Path(candidate).exists():
        return candidate
    local_pt = Path(candidate).expanduser().resolve()
    if not local_pt.is_file() or local_pt.suffix.lower() != ".pt":
        raise ValueError(f"Modèle de base non autorisé ou introuvable : {weights_arg}")
    return str(local_pt)


def train_and_export(
    dataset_dir: Path,
    output_dir: Path,
    base_weights: str = "yolo11n-cls.pt",
    epochs: int = 40,
    imgsz: int = 224,
    batch: int = 32,
    device: str = "0",
    opset: int = 17,
) -> tuple[Path, Path]:
    """Entraîne YOLO11n-cls et exporte vehicle_classifier.onnx + vehicle_classifier_labels.json."""
    labels_map, train_counts, val_counts = scan_dataset(dataset_dir)
    print(f"[Dataset OK] {len(labels_map)} classes Marque|Modèle détectées.")

    try:
        from ultralytics import YOLO
    except ImportError as exc:
        raise RuntimeError(
            "Ultralytics n'est pas installé. Exécute : pip install -r ../requirements.txt"
        ) from exc

    resolved_weights = resolve_weights(base_weights)
    model = YOLO(resolved_weights)
    results = model.train(
        data=str(dataset_dir.resolve()),
        epochs=epochs,
        imgsz=imgsz,
        batch=batch,
        device=device,
        project=str(DEFAULT_RUNS_DIR.resolve()),
        name="classifier_train",
        exist_ok=True,
    )

    best_pt: Path | None = None
    trainer = getattr(model, "trainer", None)
    if trainer is not None and getattr(trainer, "best", None):
        candidate = Path(str(trainer.best)).resolve()
        if candidate.is_file():
            best_pt = candidate
    if best_pt is None:
        fallback = (DEFAULT_RUNS_DIR / "classifier_train" / "weights" / "best.pt").resolve()
        if fallback.is_file():
            best_pt = fallback
    if best_pt is None:
        raise RuntimeError("Impossible de trouver best.pt à la fin de l'entraînement.")

    best_model = YOLO(str(best_pt))
    model_names = getattr(best_model, "names", None)
    if isinstance(model_names, dict):
        for idx, folder_name in model_names.items():
            marque, modele = parse_make_model_folder(str(folder_name))
            expected = labels_map.get(str(int(idx)))
            if expected != f"{marque}|{modele}":
                raise RuntimeError(
                    f"Décalage d'ordre de classes à l'index {idx}: attendu {expected}, obtenu {marque}|{modele}"
                )

    exported_raw = best_model.export(
        format="onnx",
        imgsz=imgsz,
        opset=opset,
        simplify=True,
        dynamic=False,
        half=False,
        nms=False,
    )
    exported_path = Path(str(exported_raw)).resolve()

    target_onnx = resolve_confined_path(output_dir, "vehicle_classifier.onnx")
    target_labels = resolve_confined_path(output_dir, "vehicle_classifier_labels.json")
    target_metrics = resolve_confined_path(output_dir, "vehicle_classifier_metrics.json")

    sha256_hex = copy_atomic(exported_path, target_onnx)
    write_json_atomic(target_labels, labels_map)

    raw_metrics = getattr(results, "results_dict", {}) or {}
    clean_metrics = {
        str(k): round(float(v), 4)
        for k, v in raw_metrics.items()
        if isinstance(v, (int, float))
    }
    write_json_atomic(
        target_metrics,
        {
            "model_name": "vehicle_classifier",
            "num_classes": len(labels_map),
            "train_counts": train_counts,
            "val_counts": val_counts,
            "epochs": epochs,
            "imgsz": imgsz,
            "opset": opset,
            "metrics": clean_metrics,
            "sha256": sha256_hex,
        },
    )
    return target_onnx, target_labels


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Entraîne YOLO11n-cls sur ./dataset et exporte vehicle_classifier.onnx + labels JSON"
    )
    parser.add_argument("--dataset-dir", type=Path, default=DEFAULT_DATASET_DIR)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--weights", default="yolo11n-cls.pt")
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--imgsz", type=int, default=224)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument(
        "--device",
        default="0",
        help="0 pour GPU Google Colab, 'cpu' pour entraîner sur CPU",
    )
    parser.add_argument("--opset", type=int, default=17)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    onnx_path, labels_path = train_and_export(
        dataset_dir=args.dataset_dir,
        output_dir=args.output_dir.resolve(),
        base_weights=args.weights,
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        opset=args.opset,
    )
    print(f"[OK] Modèle exporté : {onnx_path}")
    print(f"[OK] Labels exportés : {labels_path}")
    print("-> Copie ces 2 fichiers dans ai-worker/models/ sur ton PC.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
