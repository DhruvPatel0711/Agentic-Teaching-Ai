"""The board document: what a board holds and the rules every saved version must meet."""

import hashlib
import json
from typing import Literal

from pydantic import BaseModel, Field, ValidationError

SCHEMA_VERSION = 1
MAX_BLOCKS = 500
MAX_EDGES = 1000
MAX_BYTES = 8 * 1024 * 1024
MAX_NOTE_CHARS = 20_000
BLOCK_TYPES = (
    "note", "scene", "quiz", "practice", "choices", "math", "document", "file", "material",
    "image", "frame",
)  # fmt: skip
EDGE_LABELS = (
    "answers", "explains", "example of", "builds on", "quiz for", "shows", "from material",
    "related",
)  # fmt: skip


class Block(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,40}$")
    type: Literal[BLOCK_TYPES]  # ty: ignore[invalid-type-form]
    x: float
    y: float
    w: float = Field(gt=40, lt=6000)
    h: float = Field(gt=30, lt=6000)
    parent: str | None = None
    by: Literal["user", "tutor"] = "user"
    turn: str | None = None
    status: Literal["done", "streaming"] = "done"
    data: dict = {}


class Edge(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,40}$")
    source: str
    target: str
    label: str = Field(default="related", max_length=40)
    by: Literal["user", "tutor"] = "user"


class View(BaseModel):
    x: float = 0
    y: float = 0
    zoom: float = Field(default=1, gt=0.05, le=4)


class BoardDoc(BaseModel):
    schemaVersion: int = SCHEMA_VERSION
    view: View = View()
    blocks: list[Block] = []
    edges: list[Edge] = []


class BoardError(ValueError):
    pass


def empty_doc() -> dict:
    return BoardDoc().model_dump()


def check(raw: dict) -> BoardDoc:
    """Parse and check a document; raises BoardError with a plain reason."""
    if len(json.dumps(raw)) > MAX_BYTES:
        raise BoardError("The board is larger than 8 MB.")
    try:
        doc = BoardDoc.model_validate(raw)
    except ValidationError as e:
        first = e.errors()[0]
        where = ".".join(str(p) for p in first["loc"])
        raise BoardError(f"{where}: {first['msg']}") from e
    if doc.schemaVersion != SCHEMA_VERSION:
        raise BoardError(f"Unknown board format {doc.schemaVersion}.")
    if len(doc.blocks) > MAX_BLOCKS or len(doc.edges) > MAX_EDGES:
        raise BoardError(f"A board holds at most {MAX_BLOCKS} blocks and {MAX_EDGES} connectors.")
    ids = [b.id for b in doc.blocks]
    if len(set(ids)) != len(ids):
        raise BoardError("Two blocks share an id.")
    known = set(ids)
    frames = {b.id for b in doc.blocks if b.type == "frame"}
    for b in doc.blocks:
        if b.parent is not None and b.parent not in frames:
            raise BoardError(f"Block {b.id} sits in a frame that does not exist.")
        if b.type == "note" and len(str(b.data.get("text", ""))) > MAX_NOTE_CHARS:
            raise BoardError(f"Note {b.id} is longer than {MAX_NOTE_CHARS} characters.")
        if b.type == "material" and not isinstance(b.data.get("document_id"), str):
            raise BoardError(f"Material block {b.id} needs a document_id.")
        if b.type == "scene" and not isinstance(b.data.get("scene"), dict):
            raise BoardError(f"Scene block {b.id} needs a scene.")
    edge_ids = [e.id for e in doc.edges]
    if len(set(edge_ids)) != len(edge_ids):
        raise BoardError("Two connectors share an id.")
    for e in doc.edges:
        if e.source not in known or e.target not in known:
            raise BoardError(f"Connector {e.id} points at a block that does not exist.")
    return doc


def scene_digests(doc: BoardDoc) -> dict[str, str]:
    """Block id -> fingerprint of its scene, to re-check only scenes that changed."""
    return {
        b.id: hashlib.sha256(json.dumps(b.data["scene"], sort_keys=True).encode()).hexdigest()
        for b in doc.blocks
        if b.type == "scene"
    }


def materials(doc: BoardDoc) -> set[str]:
    return {str(b.data["document_id"]) for b in doc.blocks if b.type == "material"}
