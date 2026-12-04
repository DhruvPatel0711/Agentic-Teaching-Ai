"""Heading-aware chunking: 500-800 token chunks that never cross a section boundary."""

import re
from dataclasses import dataclass
from functools import cache

import tiktoken

from app.rag.parse import Section

TARGET_TOKENS = 600
MAX_TOKENS = 800


@dataclass
class ChunkData:
    text: str
    heading_path: str
    page: int | None
    token_count: int


@cache
def _enc() -> tiktoken.Encoding:
    return tiktoken.get_encoding("cl100k_base")


def count_tokens(text: str) -> int:
    return len(_enc().encode(text, disallowed_special=()))


def chunk_sections(sections: list[Section]) -> list[ChunkData]:
    chunks: list[ChunkData] = []
    for sec in sections:
        for text in _pack(_paragraphs(sec.text)):
            chunks.append(ChunkData(text, sec.heading_path, sec.page, count_tokens(text)))
    return chunks


def _paragraphs(text: str) -> list[str]:
    return [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]


def _pack(paragraphs: list[str]) -> list[str]:
    """Greedily join paragraphs up to TARGET_TOKENS; split any paragraph above MAX_TOKENS."""
    out: list[str] = []
    cur: list[str] = []
    cur_tokens = 0
    for para in paragraphs:
        pieces = _split_long(para) if count_tokens(para) > MAX_TOKENS else [para]
        for piece in pieces:
            n = count_tokens(piece)
            if cur and cur_tokens + n > TARGET_TOKENS:
                out.append("\n\n".join(cur))
                cur, cur_tokens = [], 0
            cur.append(piece)
            cur_tokens += n
    if cur:
        out.append("\n\n".join(cur))
    return out


def _split_long(para: str) -> list[str]:
    """Split an over-long paragraph at sentence ends, then by tokens as a last resort."""
    pieces: list[str] = []
    cur = ""
    for sentence in re.split(r"(?<=[.!?])\s+", para):
        if count_tokens(sentence) > MAX_TOKENS:  # no sentence breaks (code, tables, lists)
            if cur:
                pieces.append(cur)
                cur = ""
            ids = _enc().encode(sentence, disallowed_special=())
            pieces += [
                _enc().decode(ids[i : i + TARGET_TOKENS]) for i in range(0, len(ids), TARGET_TOKENS)
            ]
        elif cur and count_tokens(cur + " " + sentence) > TARGET_TOKENS:
            pieces.append(cur)
            cur = sentence
        else:
            cur = f"{cur} {sentence}".strip()
    if cur:
        pieces.append(cur)
    return pieces
