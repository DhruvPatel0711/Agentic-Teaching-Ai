"""The slice of the scene schema that a lesson needs.

A lesson is a scene with steps and no simulation, so the model is shown only: variables (to
show numbers), entities and crowds, connectors, labels, metric cards and the timeline. The
full schema is about 3,700 tokens; this slice is about a third of that, which leaves room for
an example inside Groq's 8,000 tokens per minute. The slice is cut from the same schema file,
and the real checker still validates the result against the full rules.
"""

import copy

from app.scenes import schema_for

_DROP_TOP = {"simulation", "scenarios", "stage"}
_KEEP_OVERLAYS = {"labels", "metricCards"}
_DROP_VARIABLE_FIELDS = {"role", "mutable", "expression", "history"}  # lessons use inputs only
LESSON_ELEMENTS = ("entity", "crowd")


def _refs(node, found: set[str]) -> None:
    if isinstance(node, dict):
        ref = node.get("$ref")
        if isinstance(ref, str) and ref.startswith("#/$defs/"):
            found.add(ref.removeprefix("#/$defs/"))
        for v in node.values():
            _refs(v, found)
    elif isinstance(node, list):
        for v in node:
            _refs(v, found)


def lesson_schema(provider: str = "groq") -> dict:
    schema = copy.deepcopy(schema_for(provider))
    props = schema["properties"]
    for key in _DROP_TOP:
        props.pop(key, None)
    overlays = props["overlays"]["properties"]
    for key in list(overlays):
        if key not in _KEEP_OVERLAYS:
            del overlays[key]
    schema["required"] = ["schemaVersion", "metadata", "variables", "elements", "timeline"]

    defs = schema["$defs"]
    defs["element"]["oneOf"] = [{"$ref": f"#/$defs/{n}"} for n in LESSON_ELEMENTS]
    for field in _DROP_VARIABLE_FIELDS:
        defs["variable"]["properties"].pop(field, None)
    defs["metadata"] = defs.get("metadata", {})
    # only keep definitions that something still points at
    keep: set[str] = set()
    todo = [schema["properties"], schema.get("required", [])]
    _refs(todo, keep)
    grew = True
    while grew:
        grew = False
        for name in list(keep):
            more: set[str] = set()
            _refs(defs.get(name, {}), more)
            if not more <= keep:
                keep |= more
                grew = True
    schema["$defs"] = {k: v for k, v in defs.items() if k in keep}
    return schema


_MATH_OVERLAYS = {"plots", "equations", "tables", "controls", "metricCards"}


def math_schema(provider: str = "groq") -> dict:
    """The slice for an interactive function explorer: variables plus plots, equations, tables and
    sliders. No elements, no timeline, no simulation."""
    schema = copy.deepcopy(schema_for(provider))
    props = schema["properties"]
    for key in list(props):
        if key not in {"schemaVersion", "metadata", "variables", "elements", "overlays"}:
            del props[key]
    overlays = props["overlays"]["properties"]
    for key in list(overlays):
        if key not in _MATH_OVERLAYS:
            del overlays[key]
    schema["required"] = ["schemaVersion", "metadata", "variables", "elements", "overlays"]
    props["elements"] = {"type": "array", "items": {"type": "object"}, "maxItems": 0}
    defs = schema["$defs"]
    keep: set[str] = set()
    _refs([props, schema["required"]], keep)
    grew = True
    while grew:
        grew = False
        for name in list(keep):
            more: set[str] = set()
            _refs(defs.get(name, {}), more)
            if not more <= keep:
                keep |= more
                grew = True
    schema["$defs"] = {k: v for k, v in defs.items() if k in keep}
    return schema


def dsa_schema(provider: str = "groq") -> dict:
    """The slice for an algorithm demo: metadata and one sort or one graph in the overlays."""
    schema = copy.deepcopy(schema_for(provider))
    props = schema["properties"]
    for key in list(props):
        if key not in {"schemaVersion", "metadata", "variables", "elements", "overlays"}:
            del props[key]
    overlays = props["overlays"]["properties"]
    for key in list(overlays):
        if key not in {"sorts", "graphs"}:
            del overlays[key]
    schema["required"] = ["schemaVersion", "metadata", "variables", "elements", "overlays"]
    props["variables"] = {"type": "array", "items": {"type": "object"}, "maxItems": 0}
    props["elements"] = {"type": "array", "items": {"type": "object"}, "maxItems": 0}
    defs = schema["$defs"]
    keep: set[str] = set()
    _refs([props, schema["required"]], keep)
    grew = True
    while grew:
        grew = False
        for name in list(keep):
            more: set[str] = set()
            _refs(defs.get(name, {}), more)
            if not more <= keep:
                keep |= more
                grew = True
    schema["$defs"] = {k: v for k, v in defs.items() if k in keep}
    return schema
