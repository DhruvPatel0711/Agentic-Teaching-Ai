"""Scene validation for the backend.

The rules live in one place, the TypeScript checker in frontend/src/engine/validate. This
module runs it as a Node command, so the backend and the browser always agree. Build it once:

    cd frontend && npm run build:validator
"""

import json
import shutil
import subprocess
from pathlib import Path
from typing import Literal

import anyio
from pydantic import BaseModel

from app.config import ROOT, settings

DEFAULT_VALIDATOR = ROOT / "frontend" / "dist-validator" / "validate-scene.mjs"
SCHEMA_FILE = ROOT / "frontend" / "src" / "engine" / "schema" / "scene.schema.json"
TIMEOUT_SECONDS = 15

# Measured (12-06): Groq and Ollama accept the schema as written. Gemini rejects it ("too many
# states for serving") until count and numeric limits are removed; the checker enforces them
# afterwards anyway. Gemini also does not know our non-standard "discriminator" hint.
_GEMINI_DROP = {
    "discriminator", "$id", "$schema", "pattern", "maxLength", "minLength", "description",
    "default", "maxItems", "minItems", "minimum", "maximum", "exclusiveMinimum",
}  # fmt: skip


class SceneValidatorError(RuntimeError):
    """The checker itself could not run (not: the scene is invalid)."""


class ValidationIssue(BaseModel):
    code: str
    severity: Literal["error", "warning"]
    message: str
    path: str
    targetId: str | None = None
    suggestion: str | None = None


class ValidationReport(BaseModel):
    ok: bool
    issues: list[ValidationIssue]

    @property
    def errors(self) -> list[ValidationIssue]:
        return [i for i in self.issues if i.severity == "error"]


def _run(scene_json: str, validator: Path, timeout: float) -> ValidationReport:
    node = shutil.which("node")
    if node is None:
        raise SceneValidatorError("Node.js is needed to check scenes, but `node` was not found.")
    if not validator.is_file():
        raise SceneValidatorError(
            f"The scene checker is not built ({validator}). "
            "Run: cd frontend && npm run build:validator"
        )
    try:
        done = subprocess.run(  # noqa: S603 - fixed command, scene text goes in via stdin only
            [node, str(validator)],
            input=scene_json.encode("utf-8"),
            capture_output=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired as e:
        raise SceneValidatorError(f"The scene checker took longer than {timeout} seconds.") from e
    if done.returncode != 0:
        raise SceneValidatorError(
            "The scene checker crashed: " + done.stderr.decode("utf-8", "replace")[:500]
        )
    return ValidationReport.model_validate_json(done.stdout)


async def validate_scene(scene: dict | str, *, validator: Path | None = None) -> ValidationReport:
    """Check a scene (a parsed dict or JSON text). An invalid scene is a normal result, with
    issues; only a checker that cannot run raises SceneValidatorError."""
    text = scene if isinstance(scene, str) else json.dumps(scene)
    path = validator or (
        Path(settings.validator_path) if settings.validator_path else DEFAULT_VALIDATOR
    )
    # A thread, because the selector event loop we must use (for psycopg) cannot spawn
    # subprocesses on Windows.
    return await anyio.to_thread.run_sync(_run, text, path, TIMEOUT_SECONDS)


def _without(node, keys: set[str]):
    if isinstance(node, dict):
        return {k: _without(v, keys) for k, v in node.items() if k not in keys}
    if isinstance(node, list):
        return [_without(v, keys) for v in node]
    return node


def schema_for(provider: str) -> dict:
    """The scene JSON Schema in the form this provider accepts for structured output."""
    schema = json.loads(SCHEMA_FILE.read_text(encoding="utf-8"))
    return _without(schema, _GEMINI_DROP) if provider == "gemini" else schema
