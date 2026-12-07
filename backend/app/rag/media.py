"""Audio and video become text (local Whisper); pictures become a description (a vision model).

Whisper runs on the CPU: the laptop GPU's memory is already taken by the voice model, and the
`base` model transcribes a minute of speech in a few seconds there. Set WHISPER_MODEL to
`small` for better accuracy at about three times the time.
"""

import asyncio
import base64
import os
from functools import cache
from pathlib import Path

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel

from app.rag.parse import Section

SECTION_SECONDS = 90  # one searchable passage per minute and a half of speech
IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif"}  # fmt: skip  # noqa: E501
MAX_IMAGE_BYTES = 8 * 1024 * 1024


@cache
def _whisper():
    from faster_whisper import WhisperModel

    return WhisperModel(os.environ.get("WHISPER_MODEL", "base"), device="cpu", compute_type="int8")


def _clock(seconds: float) -> str:
    s = int(seconds)
    return (
        f"{s // 3600}:{s // 60 % 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"
    )


def _samples(path: Path):
    """The sound track as 16 kHz mono floats (faster-whisper's own decoder needs an older PyAV)."""
    import av
    import numpy as np

    out = []
    try:
        container = av.open(str(path))
    except av.FFmpegError as e:
        raise ValueError("this file could not be opened as sound or video") from e
    with container:
        if not container.streams.audio:
            raise ValueError("this file has no sound track")
        resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
        for frame in container.decode(audio=0):
            for f in resampler.resample(frame):
                out.append(f.to_ndarray().reshape(-1))
        for f in resampler.resample(None):
            out.append(f.to_ndarray().reshape(-1))
    if not out:
        raise ValueError("this file has no sound in it")
    return np.concatenate(out).astype(np.float32) / 32768.0


def transcribe(path: Path) -> list[Section]:
    """Speech in an audio or video file, as passages headed by their start time."""
    try:
        segments, _ = _whisper().transcribe(_samples(path), vad_filter=True)
        segments = list(segments)
    except ValueError:
        raise
    except Exception as e:  # noqa: BLE001 - PyAV raises many kinds for files it cannot open
        raise ValueError(f"could not read the sound in this file ({type(e).__name__})") from e
    sections: list[Section] = []
    start, buf = None, []
    for seg in segments:
        text = seg.text.strip()
        if not text:
            continue
        if start is None:
            start = seg.start
        buf.append(text)
        if seg.end - start >= SECTION_SECONDS:
            sections.append(Section(" ".join(buf), f"From {_clock(start)}", None))
            start, buf = None, []
    if buf and start is not None:
        sections.append(Section(" ".join(buf), f"From {_clock(start)}", None))
    if not sections:
        raise ValueError("no speech found in this file")
    return sections


class _Seen(BaseModel):
    title: str
    description: str


async def describe_image(path: Path) -> tuple[str, list[Section]]:
    """What a picture shows, with any text in it copied out, so it can be searched and cited."""
    from app.llm import complete_structured

    data = await asyncio.to_thread(path.read_bytes)
    if len(data) > MAX_IMAGE_BYTES:
        raise ValueError("picture larger than 8 MB")
    mime = IMAGE_TYPES[path.suffix.lower()]
    url = f"data:{mime};base64,{base64.b64encode(data).decode()}"
    try:
        seen, _, _ = await complete_structured(
            "tutor_vision",
            [
                SystemMessage(
                    "Describe this picture for a learner's study notes: what it shows, and copy "
                    "out any text, labels, numbers or formulas in it exactly. Plain sentences; "
                    "use Markdown for formulas and lists. Title: a few words naming it."
                ),
                HumanMessage(content=[{"type": "image_url", "image_url": {"url": url}}]),
            ],
            _Seen,
            agent="reader",
        )
    except RuntimeError as e:
        raise ValueError(f"no picture model could read it right now ({str(e)[:200]})") from e
    return seen.title, [Section(seen.description.strip(), "", None)]
