"""Speech to text: the browser records, Groq's Whisper turns it into words."""

import httpx
from fastapi import APIRouter, File, HTTPException, UploadFile

from app.config import settings

router = APIRouter()

MODEL = "whisper-large-v3-turbo"
URL = "https://api.groq.com/openai/v1/audio/transcriptions"
MAX_BYTES = 8 * 1024 * 1024  # about 10 minutes of speech; the free tier allows 25 MB
ALLOWED = (
    "audio/webm",
    "audio/ogg",
    "audio/mp4",
    "audio/mpeg",
    "audio/wav",
    "audio/x-wav",
    "video/webm",
)


async def transcribe(audio: bytes, filename: str, content_type: str) -> str:
    async with httpx.AsyncClient(timeout=60) as client:
        r = await client.post(
            URL,
            headers={"Authorization": f"Bearer {settings.groq_api_key}"},
            data={"model": MODEL, "response_format": "json", "temperature": "0"},
            files={"file": (filename, audio, content_type)},
        )
    if r.status_code == 429:
        raise HTTPException(429, "Speech recognition is busy. Try again in a minute.")
    if r.status_code >= 400:
        raise HTTPException(502, "Speech recognition failed. You can type instead.")
    return str(r.json().get("text", "")).strip()


@router.post("/api/transcribe")
async def transcribe_audio(file: UploadFile = File(...)) -> dict:
    if not settings.groq_api_key:
        raise HTTPException(503, "Speech recognition needs a Groq key in .env.")
    kind = (file.content_type or "").split(";")[0].strip().lower()
    if kind not in ALLOWED:
        raise HTTPException(415, "Unsupported audio type.")
    audio = await file.read(MAX_BYTES + 1)
    if len(audio) > MAX_BYTES:
        raise HTTPException(413, "That recording is too long.")
    if not audio:
        raise HTTPException(400, "The recording is empty.")
    return {"text": await transcribe(audio, file.filename or "speech.webm", kind)}
