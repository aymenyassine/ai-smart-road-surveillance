"""Export autonome du détecteur de véhicules COCO (YOLO11n -> vehicle_detector.onnx).

Aucun dataset n'est requis : yolo11n.pt connaît déjà les 4 catégories de SmartRoad
(2=VOITURE, 3=MOTO, 5=BUS, 7=CAMION).

Exécution sur Google Colab ou en local :
    pip install -r ../requirements.txt
    python3 export_vehicle_detector.py
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import tempfile
from pathlib import Path
from typing import Sequence

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_OUTPUT_DIR = BASE_DIR / "output"
SUPPORTED_WEIGHTS = frozenset({"yolo11n.pt", "yolo11s.pt", "yolo12n.pt"})
COCO_VEHICLE_CLASSES = {
    "2": "VOITURE",
    "3": "MOTO",
    "5": "BUS",
    "7": "CAMION",
}


def resolve_confined_path(base_dir: Path, relative_name: str) -> Path:
    """Résout un nom de fichier en interdisant toute sortie hors de base_dir."""
    cleaned = relative_name.strip()
    if not cleaned or "\x00" in cleaned:
        raise ValueError("Nom de fichier de sortie invalide.")
    resolved_base = base_dir.resolve()
    resolved_target = (resolved_base / cleaned).resolve()
    if not resolved_target.is_relative_to(resolved_base):
        raise ValueError(f"Chemin hors du répertoire autorisé : {relative_name}")
    return resolved_target


def copy_atomic(source: Path, destination: Path) -> str:
    """Copie atomiquement le modèle ONNX exporté et retourne son empreinte SHA-256."""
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
    """Écrit un fichier JSON de façon atomique."""
    destination.parent.mkdir(parents=True, exist_ok=True)
    content = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    fd, tmp_name = tempfile.mkstemp(dir=destination.parent, suffix=".tmp")
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_path, destination)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def resolve_weights(weights_arg: str) -> str:
    """Autorise uniquement un poids officiel en liste blanche ou un fichier .pt local."""
    candidate = weights_arg.strip()
    if candidate in SUPPORTED_WEIGHTS and not Path(candidate).exists():
        return candidate
    local_pt = Path(candidate).expanduser().resolve()
    if not local_pt.is_file() or local_pt.suffix.lower() != ".pt":
        raise ValueError(
            f"Poids non autorisé ou introuvable : {weights_arg}. "
            f"Attendu : {sorted(SUPPORTED_WEIGHTS)} ou un fichier .pt local."
        )
    return str(local_pt)


def export_model(
    weights: str,
    output_dir: Path,
    imgsz: int = 640,
    opset: int = 17,
) -> Path:
    """Exporte YOLO11n au format ONNX compatible avec ai-worker/app/detector.py."""
    if imgsz <= 0 or opset < 12:
        raise ValueError("Paramètres imgsz ou opset invalides.")

    try:
        from ultralytics import YOLO
    except ImportError as exc:
        raise RuntimeError(
            "Ultralytics n'est pas installé. Exécute : pip install -r ../requirements.txt"
        ) from exc

    resolved_weights = resolve_weights(weights)
    output_dir.mkdir(parents=True, exist_ok=True)
    target_onnx = resolve_confined_path(output_dir, "vehicle_detector.onnx")
    target_meta = resolve_confined_path(output_dir, "vehicle_detector_meta.json")

    model = YOLO(resolved_weights)
    exported_raw = model.export(
        format="onnx",
        imgsz=imgsz,
        opset=opset,
        simplify=True,
        dynamic=False,
        half=False,
        nms=False,
    )
    exported_path = Path(str(exported_raw)).resolve()
    if not exported_path.is_file():
        raise RuntimeError("L'export ONNX n'a produit aucun fichier.")

    sha256_hex = copy_atomic(exported_path, target_onnx)
    if exported_path != target_onnx and exported_path.parent != target_onnx.parent:
        shutil.rmtree(exported_path.parent / "__pycache__", ignore_errors=True)

    write_json_atomic(
        target_meta,
        {
            "model_name": "vehicle_detector",
            "base_weights": weights,
            "output_file": target_onnx.name,
            "imgsz": imgsz,
            "opset": opset,
            "nms": False,
            "vehicle_classes": COCO_VEHICLE_CLASSES,
            "size_bytes": target_onnx.stat().st_size,
            "sha256": sha256_hex,
        },
    )
    return target_onnx


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Exporte yolo11n.pt vers output/vehicle_detector.onnx"
    )
    parser.add_argument("--weights", default="yolo11n.pt", help="Modèle YOLO de base (yolo11n.pt)")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_OUTPUT_DIR,
        help="Dossier où écrire vehicle_detector.onnx (défaut: ./output)",
    )
    parser.add_argument("--imgsz", type=int, default=640, help="Taille d'entrée (défaut: 640)")
    parser.add_argument("--opset", type=int, default=17, help="Opset ONNX (défaut: 17)")
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    onnx_path = export_model(
        weights=args.weights,
        output_dir=args.output_dir.resolve(),
        imgsz=args.imgsz,
        opset=args.opset,
    )
    print(f"[OK] Modèle exporté : {onnx_path}")
    print("-> Copie ce fichier dans ai-worker/models/vehicle_detector.onnx sur ton PC.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
