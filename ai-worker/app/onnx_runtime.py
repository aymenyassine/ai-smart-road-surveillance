"""Create ONNX Runtime sessions with automatic CUDA selection."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from onnxruntime import InferenceSession

logger = logging.getLogger(__name__)
CUDA_PROVIDER = "CUDAExecutionProvider"
CPU_PROVIDER = "CPUExecutionProvider"


def create_onnx_session(model_path: Path) -> InferenceSession:
    """Prefer CUDA and fall back to CPU if the GPU cannot initialize."""
    import onnxruntime as ort

    if CUDA_PROVIDER in ort.get_available_providers():
        try:
            session = ort.InferenceSession(str(model_path), providers=[CUDA_PROVIDER, CPU_PROVIDER])
        except Exception as exc:
            logger.warning("CUDA initialization failed for %s; trying CPU: %s", model_path.name, exc)
        else:
            provider = session.get_providers()[0]
            if provider != CUDA_PROVIDER:
                logger.warning("CUDA was unavailable for %s; using %s", model_path.name, provider)
            else:
                logger.info("ONNX model %s started with %s", model_path.name, provider)
            return session

    session = ort.InferenceSession(str(model_path), providers=[CPU_PROVIDER])
    logger.info("ONNX model %s started with %s", model_path.name, session.get_providers()[0])
    return session
