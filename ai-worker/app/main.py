import asyncio
from typing import Dict

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
import onnxruntime as ort

from app.config import settings

app = FastAPI(
    title="AI Smart Road Surveillance — Worker IA",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Stockage en mémoire de la dernière frame JPEG par caméra pour le flux live MJPEG
_latest_frames: Dict[str, bytes] = {}
_frame_events: Dict[str, asyncio.Event] = {}


@app.get("/health")
async def health():
    return {
        "status": "UP",
        "service": "ai-worker",
        "onnxruntime_version": ort.__version__,
        "providers": ort.get_available_providers(),
        "redis": f"{settings.redis_host}:{settings.redis_port}",
        "minio": settings.minio_endpoint,
        "active_live_cameras": list(_latest_frames.keys()),
    }


@app.post("/api/v1/stream/{camera_id}/frame", status_code=202)
async def push_live_frame(camera_id: str, request: Request):
    """Reçoit une frame JPEG depuis une caméra Godot 4 pour la rediffusion live."""
    body = await request.body()
    if not body:
        raise HTTPException(status_code=400, detail="Empty frame")
    _latest_frames[camera_id] = body
    event = _frame_events.setdefault(camera_id, asyncio.Event())
    event.set()
    event.clear()
    return {"camera_id": camera_id, "bytes": len(body)}


@app.get("/api/v1/stream/{camera_id}")
async def mjpeg_stream(camera_id: str):
    """Flux vidéo live MJPEG consommable directement dans React via <img src='...' />."""
    event = _frame_events.setdefault(camera_id, asyncio.Event())

    async def frame_generator():
        while True:
            frame = _latest_frames.get(camera_id)
            if frame:
                yield (
                    b"--frame\r\n"
                    b"Content-Type: image/jpeg\r\n\r\n" + frame + b"\r\n"
                )
            try:
                await asyncio.wait_for(event.wait(), timeout=1.0)
            except asyncio.TimeoutError:
                continue

    return StreamingResponse(
        frame_generator(),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )
