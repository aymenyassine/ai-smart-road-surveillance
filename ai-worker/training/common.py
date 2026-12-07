"""Shared security, configuration, YAML, and ONNX export helpers for training scripts."""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import tempfile
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

DEFAULT_YOLO_IMAGE_SIZE: int = 640
DEFAULT_CLASSIFIER_IMAGE_SIZE: int = 224
DEFAULT_ONNX_OPSET: int = 17
MAX_YAML_FILE_BYTES: int = 1 * 1024 * 1024
MAX_MANIFEST_FILE_BYTES: int = 5 * 1024 * 1024
MAX_MAKE_MODEL_LENGTH: int = 64
ALLOWED_IMAGE_EXTENSIONS: tuple[str, ...] = (".jpg", ".jpeg", ".png", ".bmp", ".webp")
SUPPORTED_PRETRAINED_WEIGHTS: frozenset[str] = frozenset(
    {
        "yolo11n.pt",
        "yolo11s.pt",
        "yolo11n-cls.pt",
        "yolo11s-cls.pt",
        "yolo12n.pt",
    }
)
SAFE_RUN_NAME_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
DEFAULT_MODELS_DIR: Path = Path(__file__).resolve().parent.parent / "models"

_SHA256_CHUNK_SIZE: int = 65536
_MIN_ONNX_OPSET: int = 11
_MAKE_MODEL_SEPARATORS: tuple[str, ...] = ("__", "|", "_", "-")


class TrainingSecurityError(ValueError):
    """Raised when a path, YAML document, or identifier violates security rules."""


class TrainingConfigError(ValueError):
    """Raised when training or export configuration is invalid or incomplete."""


class MissingTrainingDependencyError(RuntimeError):
    """Raised when an optional training dependency (Ultralytics, ONNX, etc.) is missing."""


@dataclass(frozen=True)
class YoloDatasetConfig:
    """Validated YOLO dataset layout and class mapping."""

    yaml_path: Path
    root_dir: Path
    train_dir: Path
    val_dir: Path
    test_dir: Path | None
    names: dict[int, str]


@dataclass(frozen=True)
class OnnxExportResult:
    """Metadata produced after an atomic ONNX model export."""

    source_weights: str
    output_path: Path
    imgsz: int
    opset: int
    simplify: bool
    file_size_bytes: int
    sha256: str


def _validate_raw_path_input(raw_path: Path | str, field_name: str) -> str:
    text = str(raw_path)
    if not text or not text.strip():
        raise TrainingSecurityError(f"{field_name} must not be empty.")
    if "\x00" in text:
        raise TrainingSecurityError(f"{field_name} contains a forbidden NUL byte.")
    return text


def resolve_safe_path(
    base_dir: Path | str,
    user_path: Path | str,
    field_name: str = "path",
) -> Path:
    """Resolve user_path and ensure it stays confined inside base_dir."""
    _validate_raw_path_input(base_dir, "base_dir")
    raw_user = _validate_raw_path_input(user_path, field_name)

    resolved_base = Path(base_dir).expanduser().resolve()
    candidate = Path(raw_user)
    resolved_target = (
        candidate.expanduser().resolve()
        if candidate.is_absolute()
        else (resolved_base / candidate).resolve()
    )

    if not resolved_target.is_relative_to(resolved_base):
        raise TrainingSecurityError(
            f"{field_name} escapes allowed directory '{resolved_base}': '{raw_user}'."
        )
    return resolved_target


def validate_output_dir(
    output_dir: Path | str,
    *,
    create: bool = True,
    allowed_root: Path | str | None = None,
) -> Path:
    """Validate (and optionally create) an output directory, with optional confinement."""
    _validate_raw_path_input(output_dir, "output_dir")
    if allowed_root is not None:
        resolved = resolve_safe_path(allowed_root, output_dir, field_name="output_dir")
    else:
        resolved = Path(output_dir).expanduser().resolve()

    if resolved.exists() and not resolved.is_dir():
        raise TrainingConfigError(f"Output path exists and is not a directory: '{resolved}'.")
    if create:
        resolved.mkdir(parents=True, exist_ok=True)
    return resolved


def validate_existing_dir(
    dir_path: Path | str,
    field_name: str = "directory",
    *,
    allowed_root: Path | str | None = None,
) -> Path:
    """Validate that a directory exists, with optional confinement under allowed_root."""
    _validate_raw_path_input(dir_path, field_name)
    if allowed_root is not None:
        resolved = resolve_safe_path(allowed_root, dir_path, field_name=field_name)
    else:
        resolved = Path(dir_path).expanduser().resolve()

    if not resolved.exists() or not resolved.is_dir():
        raise TrainingConfigError(f"{field_name} does not exist or is not a directory: '{resolved}'.")
    return resolved


def validate_run_name(run_name: str) -> str:
    """Validate a training run name against SAFE_RUN_NAME_PATTERN."""
    if not isinstance(run_name, str) or not SAFE_RUN_NAME_PATTERN.fullmatch(run_name):
        raise TrainingSecurityError(
            "run_name must match ^[A-Za-z0-9_-]{1,64}$."
        )
    return run_name


def write_text_atomic(target_path: Path | str, content: str) -> Path:
    """Write UTF-8 text atomically using a temporary sibling file and os.replace."""
    _validate_raw_path_input(target_path, "target_path")
    resolved = Path(target_path).expanduser().resolve()
    resolved.parent.mkdir(parents=True, exist_ok=True)

    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=resolved.parent,
            prefix=f".{resolved.name}.",
            suffix=".tmp",
            delete=False,
        ) as handle:
            tmp_path = Path(handle.name)
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_path, resolved)
        return resolved
    except BaseException:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)
        raise


def write_json_atomic(
    target_path: Path | str,
    payload: Mapping[str, object] | Sequence[object],
    *,
    indent: int = 2,
) -> Path:
    """Serialize payload as UTF-8 JSON and write it atomically."""
    serialized = json.dumps(payload, indent=indent, ensure_ascii=False) + "\n"
    return write_text_atomic(target_path, serialized)


def copy_file_atomic(source_path: Path | str, target_path: Path | str) -> Path:
    """Copy a file atomically via a temporary sibling file and os.replace."""
    _validate_raw_path_input(source_path, "source_path")
    _validate_raw_path_input(target_path, "target_path")

    resolved_src = Path(source_path).expanduser().resolve()
    resolved_dst = Path(target_path).expanduser().resolve()
    if not resolved_src.is_file():
        raise TrainingConfigError(f"Source file does not exist: '{resolved_src}'.")
    if resolved_src == resolved_dst:
        return resolved_dst

    resolved_dst.parent.mkdir(parents=True, exist_ok=True)
    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb",
            dir=resolved_dst.parent,
            prefix=f".{resolved_dst.name}.",
            suffix=".tmp",
            delete=False,
        ) as dst_handle:
            tmp_path = Path(dst_handle.name)
            with resolved_src.open("rb") as src_handle:
                shutil.copyfileobj(src_handle, dst_handle)
            dst_handle.flush()
            os.fsync(dst_handle.fileno())
        os.replace(tmp_path, resolved_dst)
        return resolved_dst
    except BaseException:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)
        raise


def compute_file_sha256(file_path: Path) -> str:
    """Compute the lowercase hexadecimal SHA-256 digest of a file."""
    resolved = Path(file_path).expanduser().resolve()
    if not resolved.is_file():
        raise TrainingConfigError(f"Cannot hash missing file: '{resolved}'.")
    digest = hashlib.sha256()
    with resolved.open("rb") as handle:
        while True:
            chunk = handle.read(_SHA256_CHUNK_SIZE)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def _strip_yaml_comment(line: str) -> str:
    """Remove an unquoted # comment while preserving quoted strings."""
    in_single = False
    in_double = False
    escaped = False
    for idx, ch in enumerate(line):
        if escaped:
            escaped = False
            continue
        if ch == "\\" and in_double:
            escaped = True
            continue
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == "#" and not in_single and not in_double:
            if idx == 0 or line[idx - 1].isspace():
                return line[:idx]
    return line


def _reject_unsafe_yaml_tokens(text: str) -> None:
    """Reject tabs, YAML tags (!/!!), anchors (&), and aliases (*) outside quotes."""
    if "\t" in text:
        raise TrainingSecurityError("Tabs are not allowed in safe YAML files.")

    in_single = False
    in_double = False
    escaped = False
    for idx, ch in enumerate(text):
        if escaped:
            escaped = False
            continue
        if ch == "\\" and in_double:
            escaped = True
            continue
        if ch == "'" and not in_double:
            in_single = not in_single
            continue
        if ch == '"' and not in_single:
            in_double = not in_double
            continue
        if in_single or in_double:
            continue
        if ch in ("!", "&", "*"):
            prev_is_boundary = idx == 0 or text[idx - 1] in (" ", ":", "[", "{", ",", "-")
            if prev_is_boundary:
                raise TrainingSecurityError(
                    f"Unsafe YAML token '{ch}' is forbidden in dataset configuration."
                )


def _split_inline_items(raw: str) -> list[str]:
    """Split comma-separated inline YAML items while respecting quotes."""
    items: list[str] = []
    current: list[str] = []
    in_single = False
    in_double = False
    escaped = False
    for ch in raw:
        if escaped:
            current.append(ch)
            escaped = False
            continue
        if ch == "\\" and in_double:
            current.append(ch)
            escaped = True
            continue
        if ch == "'" and not in_double:
            in_single = not in_single
            current.append(ch)
        elif ch == '"' and not in_single:
            in_double = not in_double
            current.append(ch)
        elif ch == "," and not in_single and not in_double:
            items.append("".join(current).strip())
            current = []
        else:
            current.append(ch)
    tail = "".join(current).strip()
    if tail:
        items.append(tail)
    return items


def _parse_yaml_scalar(raw_value: str) -> object:
    """Parse a scalar, inline list, or inline dict for the stdlib YAML fallback."""
    value = raw_value.strip()
    if not value or value in ("null", "Null", "NULL", "~"):
        return None
    if value in ("true", "True", "TRUE"):
        return True
    if value in ("false", "False", "FALSE"):
        return False

    if (value.startswith('"') and value.endswith('"')) or (
        value.startswith("'") and value.endswith("'")
    ):
        if len(value) < 2:
            raise TrainingConfigError(f"Malformed quoted YAML value: {raw_value!r}")
        if value[0] == '"':
            return json.loads(value)
        return value[1:-1].replace("''", "'")

    if value.startswith("[") and value.endswith("]"):
        inner = value[1:-1].strip()
        if not inner:
            return []
        return [_parse_yaml_scalar(item) for item in _split_inline_items(inner)]

    if value.startswith("{") and value.endswith("}"):
        inner = value[1:-1].strip()
        if not inner:
            return {}
        parsed_map: dict[object, object] = {}
        for item in _split_inline_items(inner):
            if ":" not in item:
                raise TrainingConfigError(f"Malformed inline YAML mapping entry: {item!r}")
            raw_k, raw_v = item.split(":", 1)
            parsed_map[_parse_yaml_scalar(raw_k)] = _parse_yaml_scalar(raw_v)
        return parsed_map

    if re.fullmatch(r"-?\d+", value):
        return int(value)
    if re.fullmatch(r"-?\d+\.\d+", value):
        return float(value)
    return value


def _parse_minimal_safe_yaml(text: str) -> dict[str, object]:
    """Minimal pure-stdlib safe YAML parser for YOLO dataset configurations."""
    result: dict[str, object] = {}
    current_key: str | None = None
    current_indent: int | None = None

    for line_no, raw_line in enumerate(text.splitlines(), start=1):
        stripped_comment = _strip_yaml_comment(raw_line).rstrip()
        if not stripped_comment.strip():
            continue
        _reject_unsafe_yaml_tokens(stripped_comment)

        indent = len(stripped_comment) - len(stripped_comment.lstrip(" "))
        content = stripped_comment[indent:]

        if indent == 0:
            current_key = None
            current_indent = None
            if ":" not in content:
                raise TrainingConfigError(f"Invalid YAML syntax at line {line_no}.")
            key_raw, val_raw = content.split(":", 1)
            key = str(_parse_yaml_scalar(key_raw))
            val_trimmed = val_raw.strip()
            if val_trimmed == "":
                current_key = key
                result[key] = {}
            else:
                result[key] = _parse_yaml_scalar(val_trimmed)
            continue

        if current_key is None:
            raise TrainingConfigError(f"Unexpected indentation at YAML line {line_no}.")
        if current_indent is None:
            current_indent = indent
        elif indent != current_indent:
            raise TrainingConfigError(f"Inconsistent indentation at YAML line {line_no}.")

        if content.startswith("- "):
            existing = result[current_key]
            if existing == {}:
                existing = []
                result[current_key] = existing
            if not isinstance(existing, list):
                raise TrainingConfigError(f"Mixed list/mapping under '{current_key}' at line {line_no}.")
            existing.append(_parse_yaml_scalar(content[2:]))
            continue

        if ":" not in content:
            raise TrainingConfigError(f"Invalid nested YAML entry at line {line_no}.")
        existing = result[current_key]
        if not isinstance(existing, dict):
            raise TrainingConfigError(f"Mixed mapping/list under '{current_key}' at line {line_no}.")
        sub_key_raw, sub_val_raw = content.split(":", 1)
        existing[_parse_yaml_scalar(sub_key_raw)] = _parse_yaml_scalar(sub_val_raw)

    return result


def load_yaml_safe(
    yaml_path: Path | str,
    *,
    max_bytes: int = MAX_YAML_FILE_BYTES,
) -> dict[str, object]:
    """Load a YAML file safely with size bounds, using yaml.safe_load when available."""
    _validate_raw_path_input(yaml_path, "yaml_path")
    if isinstance(max_bytes, bool) or max_bytes <= 0:
        raise TrainingConfigError("max_bytes must be a positive integer.")

    resolved = Path(yaml_path).expanduser().resolve()
    if not resolved.is_file():
        raise TrainingConfigError(f"YAML file does not exist: '{resolved}'.")

    with resolved.open("rb") as handle:
        raw_bytes = handle.read(max_bytes + 1)
    if len(raw_bytes) > max_bytes:
        raise TrainingSecurityError(
            f"YAML file '{resolved}' exceeds maximum allowed size of {max_bytes} bytes."
        )

    try:
        text = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise TrainingConfigError(f"YAML file '{resolved}' is not valid UTF-8.") from exc

    try:
        import yaml  # type: ignore[import-untyped]
    except ImportError:
        yaml = None

    if yaml is not None:
        try:
            parsed = yaml.safe_load(text)
        except yaml.constructor.ConstructorError as exc:
            raise TrainingSecurityError(
                f"Unsafe YAML construct rejected in '{resolved}': {exc}"
            ) from exc
        except yaml.YAMLError as exc:
            raise TrainingConfigError(f"Failed to parse YAML file '{resolved}': {exc}") from exc
    else:
        parsed = _parse_minimal_safe_yaml(text)

    if not isinstance(parsed, dict):
        raise TrainingConfigError(f"YAML root must be a mapping in '{resolved}'.")
    return dict(parsed)


def _normalize_yolo_names(raw_names: object) -> dict[int, str]:
    normalized: dict[int, str] = {}
    if isinstance(raw_names, list):
        for idx, value in enumerate(raw_names):
            if not isinstance(value, str) or not value.strip():
                raise TrainingConfigError(f"Invalid class name at index {idx}.")
            normalized[idx] = value.strip()
    elif isinstance(raw_names, Mapping):
        for raw_key, value in raw_names.items():
            if isinstance(raw_key, bool):
                raise TrainingConfigError("Class index cannot be a boolean.")
            try:
                idx = int(raw_key)
            except (TypeError, ValueError) as exc:
                raise TrainingConfigError(f"Invalid class index: {raw_key!r}.") from exc
            if idx < 0:
                raise TrainingConfigError(f"Class index must be non-negative: {idx}.")
            if not isinstance(value, str) or not value.strip():
                raise TrainingConfigError(f"Invalid class name for index {idx}.")
            normalized[idx] = value.strip()
    else:
        raise TrainingConfigError("YAML 'names' must be a list or mapping of class names.")

    if not normalized:
        raise TrainingConfigError("YAML 'names' must define at least one class.")
    return dict(sorted(normalized.items()))


def validate_yolo_dataset_yaml(
    yaml_path: Path | str,
    *,
    expected_names: Mapping[int, str] | None = None,
    check_dirs_exist: bool = True,
    allowed_root: Path | str | None = None,
) -> YoloDatasetConfig:
    """Validate a YOLO dataset YAML file and confine split directories inside root_dir."""
    if allowed_root is not None:
        resolved_yaml = resolve_safe_path(allowed_root, yaml_path, field_name="yaml_path")
    else:
        _validate_raw_path_input(yaml_path, "yaml_path")
        resolved_yaml = Path(yaml_path).expanduser().resolve()

    data = load_yaml_safe(resolved_yaml)

    raw_root = data.get("path")
    if raw_root is None:
        root_dir = resolved_yaml.parent.resolve()
    else:
        if not isinstance(raw_root, str) or not raw_root.strip():
            raise TrainingConfigError("YAML 'path' must be a non-empty string.")
        _validate_raw_path_input(raw_root, "path")
        candidate_root = Path(raw_root)
        root_dir = (
            candidate_root.expanduser().resolve()
            if candidate_root.is_absolute()
            else (resolved_yaml.parent / candidate_root).resolve()
        )
    if allowed_root is not None:
        root_dir = resolve_safe_path(allowed_root, root_dir, field_name="path")

    raw_train = data.get("train")
    raw_val = data.get("val")
    if not isinstance(raw_train, str) or not raw_train.strip():
        raise TrainingConfigError("YAML 'train' must be a non-empty string.")
    if not isinstance(raw_val, str) or not raw_val.strip():
        raise TrainingConfigError("YAML 'val' must be a non-empty string.")

    train_dir = resolve_safe_path(root_dir, raw_train, field_name="train")
    val_dir = resolve_safe_path(root_dir, raw_val, field_name="val")

    raw_test = data.get("test")
    test_dir: Path | None = None
    if raw_test is not None and raw_test != "":
        if not isinstance(raw_test, str) or not raw_test.strip():
            raise TrainingConfigError("YAML 'test' must be a non-empty string when provided.")
        test_dir = resolve_safe_path(root_dir, raw_test, field_name="test")

    if check_dirs_exist:
        for split_name, split_dir in (("path", root_dir), ("train", train_dir), ("val", val_dir)):
            if not split_dir.is_dir():
                raise TrainingConfigError(
                    f"Dataset '{split_name}' directory does not exist: '{split_dir}'."
                )
        if test_dir is not None and not test_dir.is_dir():
            raise TrainingConfigError(
                f"Dataset 'test' directory does not exist: '{test_dir}'."
            )

    names = _normalize_yolo_names(data.get("names"))

    if "nc" in data and data["nc"] is not None:
        raw_nc = data["nc"]
        if isinstance(raw_nc, bool) or not isinstance(raw_nc, int):
            raise TrainingConfigError("YAML 'nc' must be an integer.")
        if raw_nc != len(names):
            raise TrainingConfigError(
                f"YAML 'nc' ({raw_nc}) does not match number of classes in 'names' ({len(names)})."
            )

    if expected_names is not None:
        expected_normalized = dict(sorted(expected_names.items()))
        if names != expected_normalized:
            raise TrainingConfigError(
                f"YAML 'names' {names} does not match expected {expected_normalized}."
            )

    return YoloDatasetConfig(
        yaml_path=resolved_yaml,
        root_dir=root_dir,
        train_dir=train_dir,
        val_dir=val_dir,
        test_dir=test_dir,
        names=names,
    )


def _clean_make_model_part(raw_part: str, part_name: str) -> str:
    if "\x00" in raw_part or "/" in raw_part or "\\" in raw_part or ".." in raw_part:
        raise TrainingSecurityError(f"Invalid path characters in {part_name}: {raw_part!r}.")
    if "|" in raw_part:
        raise TrainingConfigError(f"Forbidden '|' character in {part_name}: {raw_part!r}.")
    cleaned = " ".join(raw_part.replace("_", " ").split())
    if not cleaned:
        raise TrainingConfigError(f"{part_name} must not be empty.")
    if len(cleaned) > MAX_MAKE_MODEL_LENGTH:
        raise TrainingConfigError(
            f"{part_name} exceeds maximum length of {MAX_MAKE_MODEL_LENGTH} characters."
        )
    return cleaned


def parse_make_model_folder_name(folder_name: str) -> tuple[str, str]:
    """Parse a class folder name into (marque, modele) using priority separators."""
    if not isinstance(folder_name, str) or not folder_name.strip():
        raise TrainingConfigError("Folder name must be a non-empty string.")
    if "\x00" in folder_name or "/" in folder_name or "\\" in folder_name or ".." in folder_name:
        raise TrainingSecurityError(f"Unsafe folder name rejected: {folder_name!r}.")
    if len(folder_name) > MAX_MAKE_MODEL_LENGTH:
        raise TrainingConfigError(
            f"Folder name exceeds maximum length of {MAX_MAKE_MODEL_LENGTH} characters."
        )

    raw_make: str | None = None
    raw_model: str | None = None
    for sep in _MAKE_MODEL_SEPARATORS:
        if sep in folder_name:
            raw_make, raw_model = folder_name.split(sep, 1)
            break

    if raw_make is None or raw_model is None:
        raise TrainingConfigError(
            f"Folder name '{folder_name}' must separate make and model with '__', '|', '_', or '-'."
        )

    marque = _clean_make_model_part(raw_make, "marque")
    modele = _clean_make_model_part(raw_model, "modele")
    return marque, modele


def format_canonical_make_model(marque: str, modele: str) -> str:
    """Format (marque, modele) as canonical 'Marque|Modele' label."""
    if not isinstance(marque, str) or not isinstance(modele, str):
        raise TrainingConfigError("marque and modele must be strings.")

    clean_marque = marque.strip()
    clean_modele = modele.strip()
    for field_name, value in (("marque", clean_marque), ("modele", clean_modele)):
        if not value:
            raise TrainingConfigError(f"{field_name} must not be empty.")
        if "\x00" in value or "/" in value or "\\" in value or ".." in value:
            raise TrainingSecurityError(f"Unsafe characters in {field_name}: {value!r}.")
        if "|" in value:
            raise TrainingConfigError(f"{field_name} must not contain '|': {value!r}.")
        if len(value) > MAX_MAKE_MODEL_LENGTH:
            raise TrainingConfigError(
                f"{field_name} exceeds maximum length of {MAX_MAKE_MODEL_LENGTH} characters."
            )

    return f"{clean_marque}|{clean_modele}"


def import_ultralytics_yolo() -> type[Any]:
    """Lazily import ultralytics.YOLO, raising MissingTrainingDependencyError if absent."""
    try:
        from ultralytics import YOLO  # type: ignore[import-not-found]
    except ImportError as exc:
        raise MissingTrainingDependencyError(
            "Ultralytics is not installed. Install dependencies from "
            "ai-worker/training/requirements-training.txt."
        ) from exc
    return YOLO


def resolve_weights_argument(weights_path: Path | str) -> str:
    """Validate a pretrained model alias or an existing local .pt checkpoint path."""
    raw = _validate_raw_path_input(weights_path, "weights_path").strip()
    if raw in SUPPORTED_PRETRAINED_WEIGHTS:
        return raw

    candidate = Path(raw).expanduser().resolve()
    if candidate.suffix.lower() != ".pt":
        raise TrainingSecurityError(
            f"Unsupported weights '{raw}'. Use a supported pretrained alias "
            f"({sorted(SUPPORTED_PRETRAINED_WEIGHTS)}) or an existing local .pt file."
        )
    if not candidate.is_file():
        raise TrainingConfigError(f"Local weights file does not exist: '{candidate}'.")
    return str(candidate)


def _verify_exported_onnx_file(onnx_path: Path) -> None:
    try:
        import onnx  # type: ignore[import-not-found]
    except ImportError as exc:
        raise MissingTrainingDependencyError(
            "The 'onnx' package is required when verify_onnx=True."
        ) from exc
    model = onnx.load(str(onnx_path))
    onnx.checker.check_model(model)


def export_ultralytics_model_to_onnx(
    weights_path: Path | str,
    output_path: Path | str,
    *,
    imgsz: int = DEFAULT_YOLO_IMAGE_SIZE,
    opset: int = DEFAULT_ONNX_OPSET,
    simplify: bool = True,
    dynamic: bool = False,
    half: bool = False,
    nms: bool = False,
    verify_onnx: bool = False,
    yolo_factory: Callable[[str], Any] | None = None,
) -> OnnxExportResult:
    """Export an Ultralytics model to ONNX and atomically install it at output_path."""
    if isinstance(imgsz, bool) or not isinstance(imgsz, int) or imgsz <= 0:
        raise TrainingConfigError("imgsz must be a strictly positive integer.")
    if isinstance(opset, bool) or not isinstance(opset, int) or opset < _MIN_ONNX_OPSET:
        raise TrainingConfigError(f"opset must be an integer >= {_MIN_ONNX_OPSET}.")

    _validate_raw_path_input(output_path, "output_path")
    target_path = Path(output_path).expanduser().resolve()
    if target_path.suffix.lower() != ".onnx":
        raise TrainingConfigError(f"ONNX output path must end with '.onnx': '{target_path}'.")

    resolved_weights = resolve_weights_argument(weights_path)
    factory = yolo_factory if yolo_factory is not None else import_ultralytics_yolo()
    model = factory(resolved_weights)

    exported = model.export(
        format="onnx",
        imgsz=imgsz,
        opset=opset,
        simplify=simplify,
        dynamic=dynamic,
        half=half,
        nms=nms,
    )
    if not exported:
        raise TrainingConfigError("Ultralytics export did not return an output file path.")

    exported_path = Path(str(exported)).expanduser().resolve()
    if not exported_path.is_file():
        raise TrainingConfigError(f"Exported ONNX artifact not found: '{exported_path}'.")

    if verify_onnx:
        _verify_exported_onnx_file(exported_path)

    final_path = copy_file_atomic(exported_path, target_path)
    file_size_bytes = final_path.stat().st_size
    sha256 = compute_file_sha256(final_path)

    return OnnxExportResult(
        source_weights=resolved_weights,
        output_path=final_path,
        imgsz=imgsz,
        opset=opset,
        simplify=simplify,
        file_size_bytes=file_size_bytes,
        sha256=sha256,
    )
