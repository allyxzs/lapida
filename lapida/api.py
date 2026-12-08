from __future__ import annotations

import io
import time
import uuid
from collections import OrderedDict

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from .core import MAX_BYTES, Dataset, Recipe, load_csv, summary, to_csv, transform

app = FastAPI(title="Lápida API", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"], allow_methods=["GET", "POST"], allow_headers=["*"])
_sessions: OrderedDict[str, tuple[float, Dataset]] = OrderedDict()
TTL = 3600
MAX_SESSIONS = 10


def _get(key: str) -> Dataset:
    record = _sessions.get(key)
    if record is None or time.time() - record[0] > TTL:
        _sessions.pop(key, None)
        raise HTTPException(status_code=404, detail="Arquivo expirado. Envie o CSV novamente.")
    _sessions.move_to_end(key)
    return record[1]


def _run(key: str, recipe: Recipe):
    try:
        return transform(_get(key), recipe)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/api/health")
def health():
    return {"status": "ok", "version": "0.1.0"}


@app.post("/api/datasets")
async def upload(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=415, detail="Envie um arquivo .csv.")
    data = await file.read(MAX_BYTES + 1)
    await file.close()
    try:
        dataset = load_csv(data)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    key = uuid.uuid4().hex
    for old, (created, _) in list(_sessions.items()):
        if time.time() - created > TTL:
            _sessions.pop(old, None)
    _sessions[key] = (time.time(), dataset)
    while len(_sessions) > MAX_SESSIONS:
        _sessions.popitem(last=False)
    return {"id": key, "filename": file.filename, **summary(dataset)}


@app.post("/api/datasets/{key}/preview")
def preview(key: str, recipe: Recipe):
    dataset, audit = _run(key, recipe)
    return summary(dataset, audit)


@app.post("/api/datasets/{key}/export")
def export(key: str, recipe: Recipe):
    dataset, _ = _run(key, recipe)
    payload = to_csv(dataset).encode("utf-8")
    return StreamingResponse(io.BytesIO(payload), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": 'attachment; filename="lapida-limpo.csv"'})
