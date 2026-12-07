"""What the tutor sees of a board: a short outline of every block, plus the full text of the
blocks the learner selected (or, with nothing selected, the ones nearest the middle of the view)."""

import json
import math

from app.board_doc import Block, BoardDoc

OUTLINE_CHARS = 6000  # about 1,500 tokens
DETAIL_CHARS = 12000  # about 3,000 tokens
PER_BLOCK_CHARS = 2500
NEAREST = 4


def _short(block: Block, limit: int = 80) -> str:
    d = block.data
    if block.type == "note":
        text = str(d.get("question") or d.get("text", ""))
    elif block.type == "scene":
        text = str(d.get("scene", {}).get("metadata", {}).get("title", "scene"))
    elif block.type in ("material", "image", "frame"):
        text = str(d.get("title", ""))
    else:
        card = d.get("card") or {}
        text = str(card.get("question") or card.get("title") or card.get("topic") or block.type)
    text = " ".join(text.split())
    return text[:limit] + ("…" if len(text) > limit else "")


def _detail(block: Block) -> str:
    d = block.data
    if block.type == "note":
        asked = f"Question: {d['question']}" + chr(10) + "Answer: " if d.get("question") else ""
        body = asked + str(d.get("text", ""))
    elif block.type == "scene":
        scene = d.get("scene", {})
        steps = scene.get("timeline", {}).get("steps", [])
        body = (
            str(scene.get("metadata", {}).get("title", ""))
            + "\n"
            + "\n".join(
                f"Step {i + 1}: {s.get('title', '')}. {s.get('narration', '')}"
                for i, s in enumerate(steps)
            )
        )
    elif block.type in ("material", "image", "frame"):
        body = str(d.get("title", ""))
    else:
        card = dict(d.get("card") or {})
        for secret in ("correct_index", "answer", "explanation", "key_points"):
            card.pop(secret, None)  # the tutor may see what the learner sees, not answer keys
        body = json.dumps(card, ensure_ascii=False)
    return body[:PER_BLOCK_CHARS]


def build(
    doc: BoardDoc, selected: list[str], center: tuple[float, float] | None
) -> tuple[str, list[str]]:
    """The text for the tutor and the ids of the blocks shown in full."""
    if not doc.blocks:
        return "The board is empty.", []
    frames = {b.id: _short(b, 40) for b in doc.blocks if b.type == "frame"}
    lines, used = [], 0
    for b in doc.blocks:
        line = f"- [{b.id}] {b.type}: {_short(b)}" + (
            f" (in frame {frames[b.parent]})" if b.parent in frames else ""
        )
        if used + len(line) > OUTLINE_CHARS:
            lines.append(f"- … and {len(doc.blocks) - len(lines)} more blocks")
            break
        lines.append(line)
        used += len(line)
    by_id = {b.id: b for b in doc.blocks}
    chosen = [by_id[i] for i in selected if i in by_id]
    if not chosen and center is not None:
        cx, cy = center
        chosen = sorted(
            (b for b in doc.blocks if b.type != "frame"),
            key=lambda b: math.hypot(b.x + b.w / 2 - cx, b.y + b.h / 2 - cy),
        )[:NEAREST]
    details, total, seen = [], 0, []
    for b in chosen:
        text = f"[{b.id}] {b.type}\n{_detail(b)}"
        if total + len(text) > DETAIL_CHARS:
            break
        details.append(text)
        total += len(text)
        seen.append(b.id)
    connectors = "\n".join(f"- {e.source} --{e.label}--> {e.target}" for e in doc.edges[:60])
    head = "selected by the learner" if selected else "nearest the middle of the learner's view"
    return (
        "Board outline (one line per block):\n" + "\n".join(lines)
        + (f"\n\nConnectors:\n{connectors}" if connectors else "")
        + f"\n\nBlocks {head}, in full:\n\n" + "\n\n".join(details)
    ), seen  # fmt: skip
