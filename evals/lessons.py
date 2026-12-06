"""Lesson generation check: how many topics give a valid scene within one repair.

    cd backend && uv run python ../evals/lessons.py
"""

import asyncio
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.lessons.generate import generate_lesson  # noqa: E402

TOPICS = [
    "How a TCP handshake works",
    "Why binary search is fast",
    "How a load balancer spreads requests",
    "How HTTPS keeps a connection private",
    "How a CPU cache speeds up memory access",
]


async def main() -> None:
    valid = 0
    for topic in TOPICS:
        start = time.perf_counter()
        try:
            r = await generate_lesson(topic)
        except Exception as e:  # noqa: BLE001
            print(f"ERROR  {topic}: {str(e)[:200]}")
            continue
        ok = r.scene is not None
        valid += ok
        left = [f"{i.code}@{i.path}" for i in r.issues][:3]
        print(f"{'ok   ' if ok else 'FAIL '} {topic} | attempts={r.attempts} "
              f"{r.route.provider if r.route else '-'} {time.perf_counter() - start:.0f}s {left}")
        await asyncio.sleep(8)  # stay under the free-tier token limit
    print(f"{valid}/{len(TOPICS)} valid within one repair (target 4)")


asyncio.run(main())
