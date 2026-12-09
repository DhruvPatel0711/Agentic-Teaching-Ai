"""Natural speech with Kokoro (82M parameters, runs offline on this PC's CPU).

The two model files live in data/models (kokoro-v1.0.onnx, voices-v1.0.bin; see README). Without
them the page keeps using the browser's own voice. Only one sentence group is made at a time, so
speaking never competes with the language model for the machine.
"""

import asyncio
import hashlib
import io
import os
import re
import sys
from collections import OrderedDict
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.config import ROOT

router = APIRouter()
MODEL = ROOT / "data" / "models" / "kokoro-v1.0.onnx"
VOICES = ROOT / "data" / "models" / "voices-v1.0.bin"
OFFERED = [  # a few good English voices; the model has more
    ("af_heart", "Heart (US, warm)"),
    ("af_bella", "Bella (US)"),
    ("am_michael", "Michael (US)"),
    ("bf_emma", "Emma (UK)"),
    ("bm_george", "George (UK)"),
]
MAX_CHARS = 600
CACHE_SIZE = 64

_engine = None
_lock = asyncio.Lock()
_cache: OrderedDict[str, bytes] = OrderedDict()


def available() -> bool:
    return MODEL.exists() and VOICES.exists()


def _cuda_libraries() -> None:
    """Make the pip-installed CUDA libraries findable (Windows does not search site-packages)."""
    base = Path(sys.prefix) / "Lib" / "site-packages" / "nvidia"
    if not base.exists():
        return
    for folder in {p.parent for p in base.rglob("*.dll")}:
        os.add_dll_directory(str(folder))
        os.environ["PATH"] = f"{folder}{os.pathsep}{os.environ['PATH']}"


def _load():
    """The model, on the graphics card when it can (about 3x real time), else on the CPU."""
    global _engine
    if _engine is None:
        import onnxruntime as ort
        from kokoro_onnx import Kokoro

        _cuda_libraries()
        options = ort.SessionOptions()
        options.log_severity_level = 3
        wanted = ["CUDAExecutionProvider", "CPUExecutionProvider"]
        session = ort.InferenceSession(str(MODEL), sess_options=options, providers=wanted)
        _engine = Kokoro.from_session(session, str(VOICES))
    return _engine


def _speak(text: str, voice: str, speed: float) -> bytes:
    import soundfile as sf

    samples, rate = _load().create(text, voice=voice, speed=speed, lang="en-us")
    buf = io.BytesIO()
    sf.write(buf, samples, rate, format="WAV", subtype="PCM_16")
    return buf.getvalue()


async def warm() -> None:
    """Load the model at startup (about 20 s the first time), so the first Play speaks at once."""
    if not available():
        return
    try:
        async with _lock:
            await asyncio.to_thread(_speak, "Ready.", OFFERED[0][0], 1.0)
    except Exception:  # noqa: BLE001 — a broken model only means the browser voice is used
        return


def clean(text: str) -> str:
    """Words only: no markdown marks or link addresses to be read out loud."""
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"[*_`#>|]", "", text)
    return re.sub(r"\s+", " ", text).strip()


class SpeakIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    voice: str = "af_heart"
    speed: float = Field(default=1.0, ge=0.6, le=2.0)


@router.get("/api/tts/status")
async def status() -> dict:
    return {"available": available(), "voices": [{"id": v, "label": label} for v, label in OFFERED]}


@router.post("/api/tts")
async def speak(body: SpeakIn) -> Response:
    if not available():
        raise HTTPException(503, "The natural voice is not installed. See the README to add it.")
    if body.voice not in {v for v, _ in OFFERED}:
        raise HTTPException(422, "unknown voice")
    text = clean(body.text)[:MAX_CHARS]
    if not text:
        raise HTTPException(422, "nothing to say")
    speed = round(body.speed, 2)
    key = hashlib.sha256(f"{body.voice}|{speed}|{text}".encode()).hexdigest()
    if key in _cache:
        _cache.move_to_end(key)
        return Response(_cache[key], media_type="audio/wav")
    async with _lock:  # one at a time: it must not starve the language model
        # the page may have asked ahead for the same words: made while this call waited
        audio = _cache.get(key) or await asyncio.to_thread(_speak, text, body.voice, speed)
    _cache[key] = audio
    while len(_cache) > CACHE_SIZE:
        _cache.popitem(last=False)
    return Response(audio, media_type="audio/wav")
