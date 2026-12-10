"""Every visual the tutor builds is kept, so asking again costs no model calls."""

import hashlib
import json
import re
import uuid

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from app.db import Session
from app.lessons.generate import missing_for, tidy, whole_lesson
from app.models import SavedScene
from app.scenes import validate_scene

router = APIRouter()
_FILLER = {
    "how", "does", "do", "work", "works", "working", "a", "an", "the", "of", "in", "is", "are",
    "what", "why", "show", "me", "to", "and", "explain", "visual", "interactive", "step",
}  # fmt: skip


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in _FILLER and len(w) > 1}


async def remember(scene: dict) -> uuid.UUID | None:
    """Keep a built scene once (the same content is not saved twice). Only real scenes are
    kept: a scene without a title is not something the learner could open again."""
    if not isinstance(scene.get("metadata"), dict) or not scene["metadata"].get("title"):
        return None
    digest = hashlib.sha256(json.dumps(scene, sort_keys=True).encode()).hexdigest()
    title = str(scene.get("metadata", {}).get("title", "Untitled"))[:200]
    kit = str(scene.get("metadata", {}).get("kit", ""))[:40]
    async with Session() as db:
        known = await db.scalar(select(SavedScene.id).where(SavedScene.digest == digest))
        if known:
            return known
        row = SavedScene(title=title, kit=kit, digest=digest, scene=scene)
        db.add(row)
        await db.commit()
        return row.id


async def find(topic: str) -> dict | None:
    """A saved scene whose title covers every meaningful word of the topic (and the topic is
    specific enough: at least one real word). Newest first."""
    wanted = _words(topic)
    if not wanted:
        return None
    async with Session() as db:
        rows = await db.execute(
            select(SavedScene.title, SavedScene.scene)
            .order_by(SavedScene.created_at.desc())
            .limit(300)
        )
    for title, scene in rows:
        # a lesson cut short (made before every timeline had to be whole) is made again instead
        if wanted <= _words(title) and (not scene.get("timeline") or whole_lesson(scene)):
            return scene
    return None


class SavedOut(BaseModel):
    id: uuid.UUID
    title: str
    kit: str
    objectives: list[str]


@router.get("/api/scenes", response_model=list[SavedOut])
async def list_saved():
    async with Session() as db:
        rows = list(await db.scalars(select(SavedScene).order_by(SavedScene.created_at.desc())))
    return [
        SavedOut(
            id=r.id,
            title=r.title,
            kit=r.kit,
            objectives=r.scene.get("metadata", {}).get("objectives", [])[:2],
        )
        for r in rows
    ]


@router.get("/api/scenes/{scene_id}")
async def get_saved(scene_id: uuid.UUID):
    async with Session() as db:
        row = await db.get(SavedScene, scene_id)
    if row is None:
        raise HTTPException(404, "scene not found")
    return {"id": str(row.id), "scene": row.scene}


@router.delete("/api/scenes/{scene_id}", status_code=204)
async def delete_saved(scene_id: uuid.UUID):
    async with Session() as db:
        row = await db.get(SavedScene, scene_id)
        if row is not None:
            await db.delete(row)
            await db.commit()


class SceneIn(BaseModel):
    scene: dict


@router.post("/api/scenes", status_code=201)
async def save_scene(body: SceneIn):
    """Check a scene written outside the app (the MCP server, say) and keep it. A scene that does
    not pass comes back as a 422 whose issues say what to fix, so the writer can retry."""
    scene = tidy(body.scene)
    report = await validate_scene(scene)
    issues = [{"path": i.path, "message": i.message, "fix": i.suggestion} for i in report.errors]
    if report.ok and (gap := missing_for([], scene)):
        issues.append({"path": "timeline.steps", "message": gap, "fix": None})
    if issues:
        raise HTTPException(422, {"issues": issues})
    sid = await remember(scene)
    if sid is None:
        untitled = {"path": "metadata.title", "message": "A scene needs a title.", "fix": None}
        raise HTTPException(422, {"issues": [untitled]})
    return {"id": str(sid), "title": scene["metadata"]["title"]}
