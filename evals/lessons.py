"""Visual generation check: does the Planner choose the right blocks, and is the scene valid?

    cd backend && uv run python ../evals/lessons.py [word]     # only topics containing "word"

Reports, per topic, the blocks chosen (and whether they include the ones the topic needs), the
attempts, and what the checker still complained about.
"""

import asyncio
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.lessons.generate import generate_visual, plan_visual  # noqa: E402

TOPICS: list[tuple[str, set[str]]] = [
    ("How a TCP handshake works", {"stage", "steps"}),
    ("How HTTPS keeps a connection private", {"stage", "steps"}),
    ("How a load balancer spreads requests", {"stage", "steps"}),
    ("How a CPU cache speeds up memory access", {"stage", "steps"}),
    ("Quadratic functions", {"plot"}),
    ("Sine waves: amplitude, frequency and phase", {"plot"}),
    ("Exponential growth and decay", {"plot"}),
    ("Straight lines: slope and intercept", {"plot"}),
    ("Explain photosynthesis", {"diagram"}),
    ("How the water cycle works", {"diagram"}),
    ("How the human heart pumps blood", {"diagram"}),
    ("SIP calculator: investing every month", {"calculator"}),
    ("EMI calculator for a home loan", {"calculator"}),
    ("Chance of getting 3 heads in 5 coin tosses", {"calculator"}),
    ("Bubble sort", {"array"}),
    ("Merge sort", {"array"}),
    ("Heap sort", {"array"}),
    ("Why insertion sort is fast on nearly sorted lists", {"array"}),
    ("Breadth-first search in a network", {"graph"}),
    ("Dijkstra shortest path", {"graph"}),
    ("In-order traversal of a binary search tree", {"graph"}),
    ("Walk me through how changing a moves a parabola", {"plot", "steps"}),
]


async def main() -> None:
    only = sys.argv[1].lower() if len(sys.argv) > 1 else ""
    topics = [t for t in TOPICS if only in t[0].lower()]
    valid = planned = 0
    for topic, needs in topics:
        start = time.perf_counter()
        try:
            plan = await plan_visual(topic)
            r = await generate_visual(topic, plan)
        except Exception as e:  # noqa: BLE001
            print(f"ERROR  {topic}: {str(e)[:160]}")
            continue
        right = needs <= set(r.blocks)
        planned += right
        valid += r.scene is not None
        left = [f"{i.code}@{i.path}" for i in r.issues][:3]
        print(
            f"{'ok   ' if r.scene else 'FAIL '} plan {'ok ' if right else 'OFF'} {'+'.join(r.blocks):<18} "
            f"{topic} | attempts={r.attempts} {r.route.provider if r.route else '-'} "
            f"{time.perf_counter() - start:.0f}s {left}"
        )
        await asyncio.sleep(float(os.environ.get("EVAL_PAUSE", "8")))  # stay under the free-tier token limit (Groq: about one scene a minute)
    n = len(topics)
    print(f"valid {valid}/{n}, right blocks {planned}/{n} (target: 4 of every 5 for both)")


asyncio.run(main())
