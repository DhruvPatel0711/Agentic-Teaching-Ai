"""Agent Skills (https://agentskills.io): instructions and scripts the tutor loads on demand.

Pattern (the same as Microsoft Agent Framework's): the prompt lists each skill's name and
description only; the model asks for a skill's full instructions with `load_skill`, reads extra
files with `read_skill_resource`, and runs a bundled script with `run_skill_script`. A script gets
its JSON spec on stdin and writes the file into a fresh folder; the file is then offered for
download. Every load, read and run is written to an audit log.
"""

import json
import re
import subprocess
import sys
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from app.config import ROOT

SKILLS_DIR = ROOT / "skills"
EXPORTS_DIR = ROOT / "data" / "exports"
AUDIT_LOG = ROOT / "data" / "skill_audit.jsonl"
NAME_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
SCRIPT_TIMEOUT = 120
MAX_SPEC_BYTES = 400_000
MAX_BODY_CHARS = 20_000


@dataclass
class Skill:
    name: str
    description: str
    path: Path
    body: str
    resources: list[str] = field(default_factory=list)
    scripts: list[str] = field(default_factory=list)


def parse_skill(folder: Path) -> Skill:
    """Read and validate one skill folder against the open specification; raises ValueError."""
    text = (folder / "SKILL.md").read_text(encoding="utf-8")
    match = re.match(r"^---\n(.*?)\n---\n?(.*)$", text.replace("\r\n", "\n"), re.S)
    if not match:
        raise ValueError("SKILL.md needs YAML frontmatter between --- lines")
    meta = yaml.safe_load(match.group(1)) or {}
    name, desc = str(meta.get("name", "")), str(meta.get("description", ""))
    if not NAME_RE.match(name) or len(name) > 64:
        raise ValueError(f"bad name '{name}': lowercase letters, digits, single hyphens, max 64")
    if name != folder.name:
        raise ValueError(f"name '{name}' must match the folder name '{folder.name}'")
    if not desc.strip() or len(desc) > 1024:
        raise ValueError("description must be 1 to 1024 characters")
    if len(str(meta.get("compatibility", ""))) > 500:
        raise ValueError("compatibility is over 500 characters")
    body = match.group(2).strip()
    if body.count("\n") > 500:
        raise ValueError("SKILL.md body is over 500 lines; move detail to references/")
    files = lambda sub: sorted(  # noqa: E731
        str(p.relative_to(folder)).replace("\\", "/")
        for p in (folder / sub).rglob("*")
        if p.is_file()
    )
    return Skill(
        name, desc.strip(), folder, body, files("references") + files("assets"), files("scripts")
    )


def discover(root: Path = SKILLS_DIR) -> dict[str, Skill]:
    """Every valid skill under `root`; a broken one is skipped, never fatal."""
    found: dict[str, Skill] = {}
    if not root.is_dir():
        return found
    for folder in sorted(p for p in root.iterdir() if (p / "SKILL.md").is_file()):
        try:
            skill = parse_skill(folder)
        except (ValueError, yaml.YAMLError, OSError) as e:
            audit("skipped", folder.name, error=str(e))
            continue
        found[skill.name] = skill
    return found


def catalog(skills: dict[str, Skill]) -> str:
    """The short list that goes in the system prompt (about 100 tokens per skill)."""
    if not skills:
        return ""
    lines = "\n".join(f"- {s.name}: {s.description}" for s in skills.values())
    return (
        "Skills you can load (call load_skill with the name to get exact instructions before "
        "doing the task they cover):\n" + lines
    )


def audit(event: str, skill: str, **extra) -> None:
    try:
        AUDIT_LOG.parent.mkdir(parents=True, exist_ok=True)
        with AUDIT_LOG.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps({"t": time.time(), "event": event, "skill": skill, **extra}) + "\n")
    except OSError:
        pass


def load(skills: dict[str, Skill], name: str) -> str:
    skill = skills.get(name)
    if skill is None:
        return f"No skill named '{name}'. Available: {', '.join(skills) or 'none'}."
    audit("load", name)
    extra = ""
    if skill.resources:
        extra += "\n\nResources (read with read_skill_resource): " + ", ".join(skill.resources)
    if skill.scripts:
        extra += "\nScripts (run with run_skill_script): " + ", ".join(
            Path(s).name for s in skill.scripts
        )
    return skill.body[:MAX_BODY_CHARS] + extra


def read_resource(skills: dict[str, Skill], name: str, rel: str) -> str:
    skill = skills.get(name)
    if skill is None:
        return f"No skill named '{name}'."
    if rel not in skill.resources:  # only files the skill lists: no path tricks possible
        known = ", ".join(skill.resources) or "none"
        return f"'{rel}' is not a resource of {name}. Resources: {known}."
    audit("read", name, resource=rel)
    return (skill.path / rel).read_text(encoding="utf-8")[:MAX_BODY_CHARS]


@dataclass
class ScriptResult:
    ok: bool
    message: str
    file_id: str | None = None
    file_name: str | None = None
    size: int = 0


def run_script(skills: dict[str, Skill], name: str, script: str, spec: dict) -> ScriptResult:
    """Run a bundled script with the spec on stdin. Its output file lands in a new export folder."""
    skill = skills.get(name)
    if skill is None:
        return ScriptResult(False, f"No skill named '{name}'.")
    rel = next((s for s in skill.scripts if Path(s).name == script), None)
    if rel is None:
        known = ", ".join(Path(s).name for s in skill.scripts) or "none"
        return ScriptResult(False, f"'{script}' is not a script of {name}. Scripts: {known}.")
    payload = json.dumps(spec, ensure_ascii=False).encode("utf-8")
    if len(payload) > MAX_SPEC_BYTES:
        return ScriptResult(False, "The spec is too large.")
    file_id = uuid.uuid4().hex[:12]
    out_dir = EXPORTS_DIR / file_id
    out_dir.mkdir(parents=True, exist_ok=True)
    audit("run", name, script=script, bytes=len(payload))
    try:
        proc = subprocess.run(  # noqa: S603 - our own reviewed script, fixed interpreter, no shell
            [sys.executable, "-I", str(skill.path / rel), str(out_dir)],
            input=payload, capture_output=True, timeout=SCRIPT_TIMEOUT, cwd=out_dir,
        )  # fmt: skip
    except subprocess.TimeoutExpired:
        audit("failed", name, script=script, error="timeout")
        return ScriptResult(False, "The script took too long and was stopped.")
    out = proc.stdout.decode("utf-8", "replace").strip().splitlines()
    try:
        result = json.loads(out[-1]) if out else {}
    except json.JSONDecodeError:
        result = {}
    if proc.returncode != 0 or "file" not in result:
        err = (
            result.get("error")
            or proc.stderr.decode("utf-8", "replace")[-300:]
            or "the script failed"
        )
        audit("failed", name, script=script, error=err)
        return ScriptResult(False, f"The script failed: {err}")
    path = out_dir / Path(result["file"]).name  # never trust a path from the script
    if not path.is_file():
        return ScriptResult(False, "The script reported a file that does not exist.")
    audit(
        "produced",
        name,
        script=script,
        file=path.name,
        size=path.stat().st_size,
        checks=result.get("checks"),
    )
    return ScriptResult(
        True, json.dumps(result.get("checks", {})), file_id, path.name, path.stat().st_size
    )
