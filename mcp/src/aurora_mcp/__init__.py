"""Aurora's MCP server: lets Claude (or any MCP client) draw with Aurora's scene engine.

Claude writes what a diagram shows (parts, links, steps, narration); Aurora checks it, lays it
out, routes the arrows and keeps it in the library. Needs Aurora's backend running (see the
README). Settings: AURORA_API_URL (default http://localhost:8000), AURORA_APP_URL, where the
pages open (default http://localhost:5173, the dev server), and AURORA_MCP_LOG, the call log
(default logs/mcp-calls.jsonl in this repository; "off" turns it off).
"""

import functools
import json
import os
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

import httpx
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

API = os.environ.get("AURORA_API_URL", "http://localhost:8000").rstrip("/")
APP = os.environ.get("AURORA_APP_URL", "http://localhost:5173").rstrip("/")
# shortcut: templates and the schema are read from this repository, so the server runs from a
# checkout; bundle them as package data before publishing it on its own
ROOT = Path(os.environ.get("AURORA_ROOT", Path(__file__).resolve().parents[3]))
SCENES = ROOT / "frontend" / "src" / "fixtures" / "scenes"
SCHEMA = ROOT / "frontend" / "src" / "engine" / "schema" / "scene.schema.json"
LOG = os.environ.get("AURORA_MCP_LOG", str(ROOT / "logs" / "mcp-calls.jsonl"))
TEMPLATES = {
    "lesson": "dns-lesson.json",
    "comparison": "latency-lesson.json",
    "explorer": "quadratic-explorer.json",
    "algorithm": "bubble-sort.json",
}

server = MCPServer(
    name="aurora",
    title="Aurora",
    instructions=(
        "Aurora draws interactive diagrams you can step through. To draw one: call get_template "
        "with the closest kind, change it to the topic (elements, relations, steps with "
        "narration), then call draw_scene. Say what is in the picture and what happens; leave "
        "out positions: Aurora lays the scene out and routes the arrows itself. If draw_scene "
        "lists issues, fix exactly those and call it again. Give the user the link it returns. "
        "To change an existing diagram, get_visual, edit, draw_scene."
    ),
)


def _api(method: str, path: str, **kw) -> httpx.Response:
    try:
        return httpx.request(method, f"{API}{path}", timeout=30, **kw)
    except httpx.HTTPError as e:
        raise ToolError(
            f"Aurora is not running at {API}. Start its backend (cd backend && uv run uvicorn "
            "app.main:app --port 8000) and try again."
        ) from e


def _clip(value: object, limit: int = 20_000) -> object:
    """Keeps one log line readable: a very long value is cut, and says how long it was."""
    text = json.dumps(value, ensure_ascii=False, default=str)
    return value if len(text) <= limit else f"{text[:limit]}... ({len(text)} chars)"


def logged(tool):
    """Writes every call of a tool to the call log, one JSON line: when, which tool, its
    arguments, what it returned or the error the model saw, and how long it took. The log is for
    finding problems later; it never goes to stdout, which carries the protocol."""

    @functools.wraps(tool)
    def run(*args, **kwargs):
        start = time.perf_counter()
        entry = {
            "at": datetime.now(UTC).isoformat(timespec="seconds"),
            "tool": tool.__name__,
            "args": _clip(kwargs),
        }
        try:
            out = tool(*args, **kwargs)
            entry["result"] = _clip(out)
            return out
        except Exception as e:
            entry["error"] = f"{type(e).__name__}: {e}"
            raise
        finally:
            entry["ms"] = round((time.perf_counter() - start) * 1000)
            if LOG != "off":
                try:
                    Path(LOG).parent.mkdir(parents=True, exist_ok=True)
                    with open(LOG, "a", encoding="utf-8") as f:
                        print(json.dumps(entry, ensure_ascii=False, default=str), file=f)
                except OSError:
                    pass  # a log that cannot be written never breaks the tool

    return run


@server.tool()
@logged
def draw_scene(scene: dict) -> dict:
    """Check a scene and save it to Aurora's library; returns its id, title and a link to open it.

    Use it when a diagram would explain better than words: how something works, a process, a
    comparison, an algorithm. Start from get_template. When the scene has problems nothing is
    saved and the error lists each one with where it is and how to fix it.
    """
    r = _api("POST", "/api/scenes", json={"scene": scene})
    if r.status_code == 422:
        detail = r.json().get("detail")
        issues = detail.get("issues", []) if isinstance(detail, dict) else []
        if not issues:  # the request itself did not fit (not a scene object)
            raise ToolError(f"Aurora could not read the scene: {json.dumps(detail)[:600]}")
        lines = [
            # the checker's messages often start with their own path already
            f"{n}. {i['message'] if i['message'].startswith(f'{i["path"]}:') else f'{i["path"] or "(scene)"}: {i["message"]}'}"
            + (f" Fix: {i['fix']}" if i.get("fix") else "")
            for n, i in enumerate(issues[:12], 1)
        ]
        more = f"\n...and {len(issues) - 12} more." if len(issues) > 12 else ""
        raise ToolError("Nothing was saved; fix these and call draw_scene again:\n" + "\n".join(lines) + more)
    if r.status_code >= 400:
        raise ToolError(f"Aurora answered {r.status_code}: {r.text[:300]}")
    made = r.json()
    return {"id": made["id"], "title": made["title"], "url": f"{APP}/#/lab/saved/{made['id']}"}


@server.tool()
@logged
def list_visuals(query: str = "") -> list[dict]:
    """The diagrams in Aurora's library, newest first (at most 20), optionally only those whose
    title contains every word of the query. Each has an id, a title and a link."""
    r = _api("GET", "/api/scenes")
    words = query.lower().split()
    found = [s for s in r.json() if all(w in s["title"].lower() for w in words)]
    return [{"id": s["id"], "title": s["title"], "url": f"{APP}/#/lab/saved/{s['id']}"} for s in found[:20]]


@server.tool()
@logged
def get_visual(id: str) -> dict:
    """One saved diagram's full scene, to change it and draw it again with draw_scene."""
    r = _api("GET", f"/api/scenes/{id}")
    if r.status_code == 404:
        raise ToolError(f"No diagram with id {id}; list_visuals shows the ones there are.")
    return r.json()["scene"]


@server.tool()
@logged
def get_template(kind: Literal["lesson", "comparison", "explorer", "algorithm"]) -> dict:
    """A working example scene to start from. lesson: a process told in steps (DNS lookup).
    comparison: two ways side by side (a far server against a nearby copy). explorer: maths
    with sliders (a parabola). algorithm: an algorithm run step by step (bubble sort)."""
    return json.loads((SCENES / TEMPLATES[kind]).read_text(encoding="utf-8"))


@server.resource("aurora://scene-schema", mime_type="application/json")
def scene_schema() -> str:
    """The JSON Schema every scene must follow; read it when a template does not show a field."""
    return SCHEMA.read_text(encoding="utf-8")


def main() -> None:
    server.run()
