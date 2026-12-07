"""Découpe automatiquement ./dataset/raw_images/<Marque_Modele>/*.jpg en train/ et val/.

Structure d'entrée attendue :
    dataset/raw_images/
    ├── Dacia_Logan/
    ├── Dacia_Sandero/
    ├── Peugeot_208/
    └── Renault_Clio/

Exécution :
    python3 prepare_split.py
"""

from __future__ import annotations

import argparse
import random
import shutil
from pathlib import Path
from typing import Sequence

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_RAW_DIR = BASE_DIR / "dataset" / "raw_images"
DEFAULT_OUTPUT_DIR = BASE_DIR / "dataset"
ALLOWED_IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def split_raw_images(
    raw_dir: Path,
    dataset_dir: Path,
    val_ratio: float = 0.20,
    seed: int = 42,
) -> dict[str, tuple[int, int]]:
    """Copie et répartit chaque classe de raw_images vers dataset/train et dataset/val."""
    resolved_raw = raw_dir.expanduser().resolve()
    resolved_out = dataset_dir.expanduser().resolve()
    if not resolved_raw.is_dir():
        raise FileNotFoundError(f"Dossier introuvable : {resolved_raw}")
    if not (0.05 <= val_ratio <= 0.50):
        raise ValueError("val_ratio doit être compris entre 0.05 et 0.50.")

    train_root = (resolved_out / "train").resolve()
    val_root = (resolved_out / "val").resolve()
    if not train_root.is_relative_to(resolved_out) or not val_root.is_relative_to(resolved_out):
        raise ValueError("Chemin de sortie invalide.")

    class_dirs = sorted(
        item
        for item in resolved_raw.iterdir()
        if item.is_dir() and not item.name.startswith(".")
    )
    if len(class_dirs) < 2:
        raise ValueError(
            f"Au moins 2 dossiers Marque_Modele sont requis dans {resolved_raw} "
            f"(trouvé: {len(class_dirs)})."
        )

    rng = random.Random(seed)
    summary: dict[str, tuple[int, int]] = {}

    for class_dir in class_dirs:
        images = sorted(
            img
            for img in class_dir.iterdir()
            if img.is_file() and img.suffix.lower() in ALLOWED_IMAGE_SUFFIXES
        )
        if len(images) < 2:
            raise ValueError(
                f"La classe '{class_dir.name}' doit contenir au moins 2 images (trouvé: {len(images)})."
            )

        shuffled = list(images)
        rng.shuffle(shuffled)
        val_count = max(1, min(len(shuffled) - 1, round(len(shuffled) * val_ratio)))
        val_files = shuffled[:val_count]
        train_files = shuffled[val_count:]

        target_train_dir = train_root / class_dir.name
        target_val_dir = val_root / class_dir.name
        target_train_dir.mkdir(parents=True, exist_ok=True)
        target_val_dir.mkdir(parents=True, exist_ok=True)

        for src in train_files:
            shutil.copy2(src, target_train_dir / src.name)
        for src in val_files:
            shutil.copy2(src, target_val_dir / src.name)

        summary[class_dir.name] = (len(train_files), len(val_files))

    return summary


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Découpe dataset/raw_images/<Marque_Modele> en dataset/train et dataset/val"
    )
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW_DIR)
    parser.add_argument("--dataset-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--val-ratio", type=float, default=0.20)
    parser.add_argument("--seed", type=int, default=42)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    summary = split_raw_images(
        raw_dir=args.raw_dir,
        dataset_dir=args.dataset_dir,
        val_ratio=args.val_ratio,
        seed=args.seed,
    )
    print("[OK] Découpage train/val terminé :")
    for class_name, (n_train, n_val) in summary.items():
        print(f"  - {class_name}: train={n_train}, val={n_val}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
