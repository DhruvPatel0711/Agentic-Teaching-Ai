"""Share a scene as one HTML file: the player, its styles and fonts, and the scene, all inside.

The page opens by double-click with no network and re-checks the scene before drawing it. Build the
template once:  cd frontend && npm run build:share
"""

import json
import re
import uuid
from html import escape

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel

from app.config import ROOT
from app.scenes import validate_scene

router = APIRouter()
TEMPLATE = ROOT / "frontend" / "dist-share" / "share.html"
BOARD_TEMPLATE = ROOT / "frontend" / "dist-share" / "board.html"


def _script_safe(text: str) -> str:
    """JSON that can sit inside a <script> tag without ending it or opening a comment."""
    for char, code in (
        ("<", "u003c"),
        (">", "u003e"),
        (chr(0x2028), "u2028"),
        (chr(0x2029), "u2029"),
    ):
        text = text.replace(char, chr(92) + code)
    return text


def render_page(scene: dict) -> str:
    template = TEMPLATE.read_text(encoding="utf-8")
    title = str(scene.get("metadata", {}).get("title", "Shared scene"))
    data = _script_safe(json.dumps(scene, ensure_ascii=False, separators=(",", ":")))
    # str.replace with a callable-free literal: the scene may contain "\1" or "$" safely
    return template.replace("__TUTOR_TITLE__", escape(title), 1).replace(
        "__TUTOR_PAYLOAD__", data, 1
    )


class ShareIn(BaseModel):
    scene: dict


@router.post("/api/scenes/share")
async def share_scene(body: ShareIn):
    if not TEMPLATE.exists():
        raise HTTPException(
            503, "The share page is not built. Run: cd frontend && npm run build:share"
        )
    report = await validate_scene(body.scene)
    if not report.ok:
        raise HTTPException(422, "That scene does not pass the checker, so it was not shared.")
    title = str(body.scene.get("metadata", {}).get("title", "scene"))
    name = re.sub(r"[^A-Za-z0-9 _-]", "", title).strip().replace(" ", "-")[:60] or "scene"
    return Response(
        render_page(body.scene),
        media_type="text/html; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{name}.html"'},
    )


@router.post("/api/boards/{board_id}/export")
async def export_board(board_id: uuid.UUID):
    """The whole board as one read-only HTML file. Only the board travels: no chat, no profile,
    no library contents. Scenes are checked again here and again when the page opens."""
    from app.board_doc import BoardError, check
    from app.db import Session
    from app.models import Board

    if not BOARD_TEMPLATE.exists():
        raise HTTPException(
            503, "The board page is not built. Run: cd frontend && npm run build:share"
        )
    async with Session() as db:
        board = await db.get(Board, board_id)
    if board is None:
        raise HTTPException(404, "board not found")
    try:
        doc = check(board.doc).model_dump()
    except BoardError as e:
        raise HTTPException(422, str(e)) from e
    for b in doc["blocks"]:
        if b["type"] == "scene" and not (await validate_scene(b["data"]["scene"])).ok:
            b["type"], b["data"] = (
                "note",
                {
                    "text": "*A scene here did not pass the checker and was left out.*",
                    "format": "markdown",
                },
            )
        if b["type"] == "material":
            b["data"] = {"title": b["data"].get("title", "File")}  # the file itself never leaves
    template = BOARD_TEMPLATE.read_text(encoding="utf-8")
    data = _script_safe(
        json.dumps({"title": board.title, "doc": doc}, ensure_ascii=False, separators=(",", ":"))
    )
    name = re.sub(r"[^A-Za-z0-9 _-]", "", board.title).strip().replace(" ", "-")[:60] or "board"
    return Response(
        template.replace("__TUTOR_TITLE__", escape(board.title), 1).replace(
            "__TUTOR_PAYLOAD__", data, 1
        ),
        media_type="text/html; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{name}.html"'},
    )
