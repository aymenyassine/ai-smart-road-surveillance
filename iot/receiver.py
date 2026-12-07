"""Receive simulated camera captures and announce committed passages over MQTT."""
import asyncio
import io
import json
import logging
import os
import sqlite3
from contextlib import asynccontextmanager, closing
from datetime import datetime
from threading import Event, Thread
from typing import Annotated

from fastapi import FastAPI, Header, HTTPException, Path as FastApiPath, Request, Response
from PIL import Image, UnidentifiedImageError
from paho.mqtt import MQTTException
from paho.mqtt import client as mqtt
from paho.mqtt.publish import single

DB = os.getenv("SMARTROAD_DB", "passages.sqlite")
TOPIC = "smartroad/passages"
MAX_BYTES = 4 * 1024 * 1024
JPEG_MAGIC_PREFIX = b"\xff\xd8\xff"
MAX_IMAGE_PIXELS = 16_777_216
Device = Annotated[str, Header(pattern=r"^[A-Za-z0-9_-]{1,64}$")]


def persist(event, jpeg):
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        previous = db.execute("SELECT metadata, jpeg FROM passages WHERE id=?", (event["event_id"],)).fetchone()
        if previous:
            return previous == (json.dumps(event), jpeg)
        db.execute("INSERT INTO passages(id,metadata,jpeg) VALUES(?,?,?)",
                   (event["event_id"], json.dumps(event), jpeg))
        return True


def publish_pending(stop):
    while not stop.is_set():
        try:
            with closing(sqlite3.connect(DB)) as db:
                row = db.execute("SELECT id, metadata FROM passages WHERE sent=0 ORDER BY rowid LIMIT 1").fetchone()
                if row:
                    single(TOPIC, row[1], qos=1, hostname=os.getenv("MQTT_HOST", "127.0.0.1"),
                           protocol=mqtt.MQTTv311)
                    with db:
                        db.execute("UPDATE passages SET sent=1 WHERE id=?", (row[0],))
                    continue
        except (OSError, sqlite3.Error, MQTTException) as exc:
            logging.warning("MQTT publication pending: %s", exc)
        stop.wait(1)


@asynccontextmanager
async def lifespan(_app):
    with closing(sqlite3.connect(DB)) as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("""CREATE TABLE IF NOT EXISTS passages(
            id TEXT PRIMARY KEY, metadata TEXT NOT NULL, jpeg BLOB NOT NULL,
            sent INTEGER NOT NULL DEFAULT 0)""")
    stop = Event()
    worker = Thread(target=publish_pending, args=(stop,), daemon=True)
    worker.start()
    try:
        yield
    finally:
        stop.set()
        worker.join(timeout=2)


app = FastAPI(lifespan=lifespan)


@app.post("/api/v1/detect", status_code=202)
async def accept(request: Request, x_event_id: Annotated[str, Header(pattern=r"^[a-f0-9]{32}$")],
                 x_camera_id: Device, x_sensor_id: Device, x_captured_at: Annotated[datetime, Header()]):
    if request.headers.get("content-type") != "image/jpeg":
        raise HTTPException(415, "Expected image/jpeg")
    if x_captured_at.utcoffset() is None:
        raise HTTPException(422, "Timestamp requires a timezone")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "Capture too large")
        data.extend(chunk)
    if not data or not data.startswith(JPEG_MAGIC_PREFIX):
        raise HTTPException(status_code=422, detail="invalid jpeg")
    try:
        with Image.open(io.BytesIO(data), formats=("JPEG",)) as image:
            width, height = image.size
            if width <= 0 or height <= 0 or width * height > MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail="image dimensions too large")
            image.verify()
    except (OSError, UnidentifiedImageError, Image.DecompressionBombError):
        raise HTTPException(status_code=422, detail="invalid jpeg") from None
    event = dict(event_id=x_event_id, camera_id=x_camera_id, sensor_id=x_sensor_id,
                 captured_at=x_captured_at.isoformat(), image_path=f"/api/v1/passages/{x_event_id}/image")
    if not await asyncio.to_thread(persist, event, bytes(data)):
        raise HTTPException(409, "Event ID already used for another capture")
    return event


@app.get("/api/v1/passages")
def latest():
    with closing(sqlite3.connect(DB)) as db:
        return [dict(**json.loads(meta), mqtt_published=bool(sent)) for meta, sent in
                db.execute("SELECT metadata, sent FROM passages ORDER BY rowid DESC LIMIT 50")]


@app.get("/api/v1/passages/{event_id}/image")
def get_image(event_id: Annotated[str, FastApiPath(pattern=r"^[A-Za-z0-9_-]{1,64}$")]):
    with closing(sqlite3.connect(DB)) as db:
        row = db.execute("SELECT jpeg FROM passages WHERE id=?", (event_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "Unknown event")
    return Response(row[0], media_type="image/jpeg")
