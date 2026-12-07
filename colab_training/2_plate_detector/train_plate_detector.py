"""Entraînement autonome du détecteur de plaques (YOLO11n -> plate_detector.onnx).

Place tes images et labels YOLO dans ./dataset/ :
    dataset/
    ├── data.yaml
    ├── images/
    │   ├── train/  (*.jpg / *.png)
    │   └── val/    (*.jpg / *.png)
    └── labels/
        ├── train/  (*.txt : 0 cx cy w h)
        └── val/    (*.txt : 0 cx cy w h)

Exécution sur Google Colab (GPU T4) :
    pip install -r ../requirements.txt
    python3 train_plate_detector.py --epochs 50 --device 0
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
DEFAULT_DATASET_YAML = BASE_DIR / "dataset" / "data.yaml"
DEFAULT_OUTPUT_DIR = BASE_DIR / "output"
DEFAULT_RUNS_DIR = BASE_DIR / "runs"
ALLOWED_IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
SUPPORTED_WEIGHTS = frozenset({"yolo11n.pt", "yolo11s.pt", "yolo12n.pt"})
MAX_YAML_BYTES = 1 * 1024 * 1024


def resolve_confined_path(base_dir: Path, user_path: str | Path) -> Path:
    """Confine un chemin relatif à l'intérieur de base_dir."""
    raw = str(user_path).strip()
    if not raw or "\x00" in raw:
        raise ValueError("Chemin vide ou invalide.")
    resolved_base = base_dir.resolve()
    candidate = Path(raw)
    resolved_target = (
        candidate.resolve()
        if candidate.is_absolute()
        else (resolved_base / candidate).resolve()
    )
    if not resolved_target.is_relative_to(resolved_base):
        raise ValueError(f"Chemin hors du dossier autorisé ({resolved_base}) : {user_path}")
    return resolved_target


def copy_atomic(source: Path, destination: Path) -> str:
    """Copie atomiquement un fichier binaire et retourne son SHA-256."""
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
    """Écrit un JSON de manière atomique."""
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


def count_images(directory: Path) -> int:
    if not directory.is_dir():
        return 0
    return sum(
        1
        for item in directory.rglob("*")
        if item.is_file() and item.suffix.lower() in ALLOWED_IMAGE_SUFFIXES
    )


def validate_plate_dataset(yaml_path: Path) -> tuple[int, int]:
    """Vérifie data.yaml (yaml.safe_load), le confinement des dossiers et la présence d'images."""
    resolved_yaml = yaml_path.expanduser().resolve()
    if not resolved_yaml.is_file():
        raise FileNotFoundError(f"Fichier data.yaml introuvable : {resolved_yaml}")
    if resolved_yaml.stat().st_size > MAX_YAML_BYTES:
        raise ValueError("Fichier data.yaml trop volumineux (> 1 Mo).")

    try:
        import yaml
    except ImportError as exc:
        raise RuntimeError(
            "PyYAML n'est pas installé. Exécute : pip install -r ../requirements.txt"
        ) from exc

    parsed = yaml.safe_load(resolved_yaml.read_text(encoding="utf-8"))
    if not isinstance(parsed, dict):
        raise ValueError("data.yaml doit contenir un objet YAML valide.")

    raw_root = str(parsed.get("path", ".")).strip() or "."
    dataset_root = resolve_confined_path(resolved_yaml.parent, raw_root)
    train_dir = resolve_confined_path(dataset_root, str(parsed.get("train", "")))
    val_dir = resolve_confined_path(dataset_root, str(parsed.get("val", "")))

    names = parsed.get("names")
    if isinstance(names, list):
        normalized_names = {idx: str(name) for idx, name in enumerate(names)}
    elif isinstance(names, dict):
        normalized_names = {int(k): str(v) for k, v in names.items()}
    else:
        raise ValueError("Champ 'names' manquant ou invalide dans data.yaml.")

    if len(normalized_names) != 1 or 0 not in normalized_names:
        raise ValueError(
            f"Le détecteur de plaques exige exactement 1 classe d'ID 0 (reçu: {normalized_names})."
        )

    train_count = count_images(train_dir)
    val_count = count_images(val_dir)
    if train_count == 0 or val_count == 0:
        raise ValueError(
            f"Dataset vide ! Images trouvées -> train: {train_count}, val: {val_count}. "
            f"Dépose tes images dans {train_dir} et {val_dir} avant de lancer l'entraînement."
        )
    return train_count, val_count


def resolve_weights(weights_arg: str) -> str:
    candidate = weights_arg.strip()
    if candidate in SUPPORTED_WEIGHTS and not Path(candidate).exists():
        return candidate
    local_pt = Path(candidate).expanduser().resolve()
    if not local_pt.is_file() or local_pt.suffix.lower() != ".pt":
        raise ValueError(f"Modèle de base non autorisé ou introuvable : {weights_arg}")
    return str(local_pt)


def train_and_export(
    data_yaml: Path,
    output_dir: Path,
    base_weights: str = "yolo11n.pt",
    epochs: int = 50,
    imgsz: int = 640,
    batch: int = 16,
    device: str = "0",
    opset: int = 17,
) -> Path:
    """Fine-tune YOLO11n sur les plaques puis exporte output/plate_detector.onnx."""
    train_count, val_count = validate_plate_dataset(data_yaml)
    print(f"[Dataset OK] {train_count} images train | {val_count} images val")

    try:
        from ultralytics import YOLO
    except ImportError as exc:
        raise RuntimeError(
            "Ultralytics n'est pas installé. Exécute : pip install -r ../requirements.txt"
        ) from exc

    resolved_weights = resolve_weights(base_weights)
    model = YOLO(resolved_weights)
    results = model.train(
        data=str(data_yaml.resolve()),
        epochs=epochs,
        imgsz=imgsz,
        batch=batch,
        device=device,
        project=str(DEFAULT_RUNS_DIR.resolve()),
        name="plate_train",
        exist_ok=True,
    )

    best_pt: Path | None = None
    trainer = getattr(model, "trainer", None)
    if trainer is not None and getattr(trainer, "best", None):
        candidate = Path(str(trainer.best)).resolve()
        if candidate.is_file():
            best_pt = candidate
    if best_pt is None:
        fallback = (DEFAULT_RUNS_DIR / "plate_train" / "weights" / "best.pt").resolve()
        if fallback.is_file():
            best_pt = fallback
    if best_pt is None:
        raise RuntimeError("Impossible de trouver best.pt à la fin de l'entraînement.")

    best_model = YOLO(str(best_pt))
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
    target_onnx = resolve_confined_path(output_dir, "plate_detector.onnx")
    target_metrics = resolve_confined_path(output_dir, "plate_detector_metrics.json")
    sha256_hex = copy_atomic(exported_path, target_onnx)

    raw_metrics = getattr(results, "results_dict", {}) or {}
    clean_metrics = {
        str(k): round(float(v), 4)
        for k, v in raw_metrics.items()
        if isinstance(v, (int, float))
    }
    write_json_atomic(
        target_metrics,
        {
            "model_name": "plate_detector",
            "train_images": train_count,
            "val_images": val_count,
            "epochs": epochs,
            "imgsz": imgsz,
            "opset": opset,
            "nms": False,
            "metrics": clean_metrics,
            "sha256": sha256_hex,
        },
    )
    return target_onnx


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Entraîne YOLO11n sur ./dataset et exporte ./output/plate_detector.onnx"
    )
    parser.add_argument("--data-yaml", type=Path, default=DEFAULT_DATASET_YAML)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--weights", default="yolo11n.pt")
    parser.add_argument("--epochs", type=int, default=50)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument(
        "--device",
        default="0",
        help="0 pour GPU Google Colab, 'cpu' pour entraîner sur CPU",
    )
    parser.add_argument("--opset", type=int, default=17)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    onnx_path = train_and_export(
        data_yaml=args.data_yaml,
        output_dir=args.output_dir.resolve(),
        base_weights=args.weights,
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        opset=args.opset,
    )
    print(f"[OK] Détecteur de plaques exporté : {onnx_path}")
    print("-> Copie ce fichier dans ai-worker/models/plate_detector.onnx sur ton PC.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
