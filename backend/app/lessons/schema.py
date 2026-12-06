"""Helpers for cutting the scene schema down to the blocks a scene uses (see blocks.py)."""


def collect_refs(node, found: set[str]) -> None:
    """Names of every `#/$defs/<name>` that a piece of schema points at."""
    if isinstance(node, dict):
        ref = node.get("$ref")
        if isinstance(ref, str) and ref.startswith("#/$defs/"):
            found.add(ref.removeprefix("#/$defs/"))
        for v in node.values():
            collect_refs(v, found)
    elif isinstance(node, list):
        for v in node:
            collect_refs(v, found)
