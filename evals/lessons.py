"""Lesson generation check: how many topics give a valid scene within one repair.

    cd backend && uv run python ../evals/lessons.py [lesson|math|dsa]
"""

import asyncio
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.lessons.generate import generate_scene  # noqa: E402

TOPICS = [
    ("lesson", "How a TCP handshake works"),
    ("lesson", "Why binary search is fast"),
    ("lesson", "How a load balancer spreads requests"),
    ("lesson", "How HTTPS keeps a connection private"),
    ("lesson", "How a CPU cache speeds up memory access"),
    ("math", "Quadratic functions"),
    ("math", "Sine waves: amplitude, frequency and phase"),
    ("math", "Exponential growth and decay"),
    ("math", "Straight lines: slope and intercept"),
    ("math", "The reciprocal function 1/x"),
    ("dsa", "Bubble sort"),
    ("dsa", "Insertion sort"),
    ("dsa", "Selection sort"),
    ("dsa", "Merge sort"),
    ("dsa", "Why insertion sort is fast on nearly sorted lists"),
    ("dsa", "Quick sort"),
    ("dsa", "Heap sort"),
    ("dsa", "Breadth-first search in a network"),
    ("dsa", "Depth-first search"),
    ("dsa", "Dijkstra shortest path"),
    ("dsa", "In-order traversal of a binary search tree"),
]


async def main() -> None:
    valid = 0
    only = sys.argv[1] if len(sys.argv) > 1 else ""
    topics = [t for t in TOPICS if only in t[0]]
    for kind, topic in topics:
        start = time.perf_counter()
        try:
            r = await generate_scene(topic, kind)
        except Exception as e:  # noqa: BLE001
            print(f"ERROR  {topic}: {str(e)[:200]}")
            continue
        ok = r.scene is not None
        valid += ok
        left = [f"{i.code}@{i.path}" for i in r.issues][:3]
        print(f"{'ok   ' if ok else 'FAIL '} [{kind}] {topic} | attempts={r.attempts} "
              f"{r.route.provider if r.route else '-'} {time.perf_counter() - start:.0f}s {left}")
        await asyncio.sleep(8)  # stay under the free-tier token limit
    print(f"{valid}/{len(topics)} valid within one repair (target: 4 of every 5)")


asyncio.run(main())
