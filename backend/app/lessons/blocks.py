"""The building blocks the Visualizer composes from.

Each block names the parts of the scene format it uses. A scene is made of the blocks the
Planner chose for the question; the schema shown to the model and the rules it reads are cut to
exactly those blocks, which keeps requests small and stops the model from reaching for things
the question does not need. The real checker still validates the result against the full schema.
"""

import copy
import json
from dataclasses import dataclass

from app.config import ROOT
from app.lessons.schema import collect_refs
from app.prompts import PROMPTS_DIR
from app.scenes import schema_for

FIXTURES = ROOT / "frontend" / "src" / "fixtures" / "scenes"


@dataclass(frozen=True)
class Block:
    description: str
    top: frozenset[str] = frozenset()  # top-level scene properties it needs
    overlays: frozenset[str] = frozenset()  # overlay properties it needs
    example: str | None = None  # a fixture shown to the model when this block is used
    keeps_variable_roles: bool = False


BLOCKS: dict[str, Block] = {
    "stage": Block(
        "a diagram of things and connections",
        frozenset({"elements", "relations", "stage", "zones"}),
        frozenset({"labels", "statuses"}),
        "dns-lesson",
    ),
    "diagram": Block(
        "a flat picture of a natural process or structure: round figures, labels, arrows",
        frozenset({"elements", "relations", "stage", "zones"}),
        frozenset({"labels", "statuses"}),
        "photosynthesis",
    ),
    "steps": Block("narrated steps that reveal other blocks", frozenset({"timeline"})),
    "plot": Block(
        "functions with typed inputs, equation, table",
        overlays=frozenset({"plots", "equations", "tables", "controls"}),
        example="quadratic-explorer",
        keeps_variable_roles=True,
    ),
    "calculator": Block(
        "a calculator: inputs the learner sets, exact results, a chart and a table",
        overlays=frozenset({"plots", "tables", "controls"}),
        example="sip-calculator",
        keeps_variable_roles=True,
    ),
    "array": Block(
        "a sorting algorithm run step by step",
        frozenset({"trace"}),
        frozenset({"arrays", "lists", "codes", "workCharts", "controls"}),
        "bubble-sort",
        True,
    ),
    "graph": Block(
        "a graph or tree algorithm run step by step",
        frozenset({"trace"}),
        frozenset({"graphs", "lists", "codes", "controls"}),
        "graph-dijkstra",
        True,
    ),
}
# the symbols for natural processes (the rest are for computer systems), as in the diagram rules
NATURE_ICONS = (
    "leaf sun droplet droplets sprout tree flower wind waves snowflake thermometer flame atom dna "
    "microscope test-tube heart heart-pulse bone activity apple fish bird bug mountain moon earth "
    "cloud-rain cloud-sun battery magnet orbit recycle factory pill eye sparkles wheat egg "
    "lightbulb rocket circle hexagon utensils"
).split()
SHARED_ICONS = {
    "cloud",
    "brain",
    "zap",
    "flask-conical",
}  # fit a natural process and a system alike
ALWAYS_OVERLAYS = frozenset({"metricCards"})
KITS = {
    "stage": "systems",
    "diagram": "science",
    "plot": "mathematics",
    "calculator": "mathematics",
    "array": "algorithms",
    "graph": "algorithms",
}
MIXED_EXAMPLE = "sorting-cost-lesson"  # shows narrated steps, a trace, numbers and a plot together


def normalize(blocks: list[str]) -> list[str]:
    """Known blocks only, in a fixed order, no repeats; narrated steps never stand alone."""
    seen = [b for b in BLOCKS if b in set(blocks)]
    if "diagram" in seen and "stage" in seen:  # one picture: the flat diagram replaces the 3D stage
        seen.remove("stage")
    if seen == ["steps"]:
        seen.insert(0, "stage")
    return seen or ["stage", "steps"]


def _strip_descriptions(node) -> None:
    if isinstance(node, dict):
        node.pop("description", None)
        for v in node.values():
            _strip_descriptions(v)
    elif isinstance(node, list):
        for v in node:
            _strip_descriptions(v)


def compose_schema(blocks: list[str], provider: str = "groq") -> dict:
    chosen = [BLOCKS[b] for b in normalize(blocks)]
    top = {"schemaVersion", "metadata", "variables"}.union(*(b.top for b in chosen))
    overlays = set(ALWAYS_OVERLAYS).union(*(b.overlays for b in chosen))
    schema = copy.deepcopy(schema_for(provider))
    props = schema["properties"]
    for key in list(props):
        if key not in top and key not in {"elements", "overlays"}:
            del props[key]
    ov = props["overlays"]["properties"]
    for key in list(ov):
        if key not in overlays:
            del ov[key]
    _strip_descriptions(
        schema
    )  # the block rules explain every field; the slice only needs the shape
    defs = schema["$defs"]
    if "elements" in top:
        defs["element"]["oneOf"] = [{"$ref": "#/$defs/entity"}, {"$ref": "#/$defs/crowd"}]
        # never drawn and never taught by the rules; models filled it with state names
        defs["entity"]["properties"].pop("stateRef", None)
        # a diagram offers only round figures and nature symbols, a stage only its own shapes and
        # computer symbols: each half of the list is dead weight for the other, on a tight budget
        entity = defs["entity"]["properties"]
        nature = {"figure"}, set(NATURE_ICONS)
        if "diagram" in {name for name in normalize(blocks)}:
            entity["variant"]["enum"] = ["figure"]
            keep = nature[1] | SHARED_ICONS
            entity["icon"]["enum"] = [i for i in entity["icon"]["enum"] if i in keep]
        else:
            entity["variant"]["enum"] = [v for v in entity["variant"]["enum"] if v not in nature[0]]
            entity["icon"]["enum"] = [i for i in entity["icon"]["enum"] if i not in nature[1]]
    else:
        props["elements"] = {"type": "array", "items": {"type": "object"}, "maxItems": 0}
    if not any(b.keeps_variable_roles for b in chosen):  # narrated diagrams only use input numbers
        for field_name in ("role", "mutable", "expression", "history"):
            defs["variable"]["properties"].pop(field_name, None)
    if "timeline" not in top:
        props.pop("timeline", None)
    required = ["schemaVersion", "metadata", "variables", "elements"]
    required += [k for k in ("timeline", "trace") if k in top]
    schema["required"] = required
    keep: set[str] = set()
    collect_refs([props, required], keep)
    grew = True
    while grew:
        grew = False
        for name in list(keep):
            more: set[str] = set()
            collect_refs(defs.get(name, {}), more)
            if not more <= keep:
                keep |= more
                grew = True
    schema["$defs"] = {k: v for k, v in defs.items() if k in keep}
    return schema


def _fixture(name: str) -> str:
    return json.dumps(
        json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8")),
        separators=(",", ":"),
        ensure_ascii=False,
    )


def compose_prompt(blocks: list[str], examples: bool = True) -> str:
    """The rules for these blocks; no examples for a repair, which already has its own scene."""
    names = normalize(blocks)
    template = (PROMPTS_DIR / "compose_scene.md").read_text(encoding="utf-8")
    rules = "\n\n".join(
        (PROMPTS_DIR / "blocks" / f"{b}.md").read_text(encoding="utf-8").strip() for b in names
    )
    combined = (
        "steps" in names and len(names) > 1 and any(b in names for b in ("plot", "array", "graph"))
    )
    if not examples:
        shown_examples: list[tuple[str, str | None]] = []
    elif combined:
        shown_examples = [
            ("narrated steps with a real sort, live numbers and a plot together", MIXED_EXAMPLE)
        ]
    else:
        shown_examples = [
            (f"{b}: {BLOCKS[b].description}", BLOCKS[b].example) for b in names if BLOCKS[b].example
        ]
    shown = "\n\n".join(
        f"Example of a valid scene ({what}). Copy the shape, not the content:\n{_fixture(name)}"
        for what, name in shown_examples
        if name
    )
    return (
        template.replace("BLOCK_NAMES", ", ".join(names))
        .replace("BLOCK_RULES", rules)
        .replace("EXAMPLES", shown)
    )


def kit_for(blocks: list[str]) -> str:
    for b in normalize(blocks):
        if b in KITS:
            return KITS[b]
    return "systems"
