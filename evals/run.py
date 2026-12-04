"""Run the eval cases against the real models and save a report.

    cd backend
    uv run python ../evals/run.py            # all cases
    uv run python ../evals/run.py quiz-      # only cases whose id contains "quiz-"

This calls Groq and Gemini, so it uses free-tier quota (about 3 model calls per case).
Automatic checks are rough: read the saved transcript before trusting a pass or a fail.
"""

import asyncio
import json
import re
import sys
import time
import uuid
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "backend"))

from sqlalchemy import select  # noqa: E402

from app.agent.runner import run_turn  # noqa: E402
from app.db import Session  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Document  # noqa: E402
from app.rag.ingest import ingest_document  # noqa: E402

CORPUS = HERE.parent / "backend" / "tests" / "corpus"
PAUSE_SECONDS = 6  # eases the free tier's per-minute token limit between cases


async def ensure_corpus() -> None:
    """The cases ask about the three test documents; upload any that are missing."""
    async with Session() as db:
        have = set(await db.scalars(select(Document.title).where(Document.status == "ready")))
        missing = [p for p in sorted(CORPUS.glob("*.md")) if p.name not in have]
        ids = []
        for path in missing:
            doc = Document(kind="text", title=path.name, source=path.name, stored_path=str(path))
            db.add(doc)
            await db.flush()
            ids.append(doc.id)
        await db.commit()
    for doc_id in ids:
        await ingest_document(doc_id)
    if ids:
        print(f"uploaded {len(ids)} missing test document(s)")


def check(expect: dict, text: str, activity: list[dict], sources: list[dict]) -> list[str]:
    """Return a list of failed expectations (empty = pass)."""
    failed = []
    low = text.lower()
    agents = {a["agent"] for a in activity}
    activity_text = " | ".join(a["text"] for a in activity).lower()
    cited = {int(n) for n in re.findall(r"\[(\d{1,2})\]", text)}
    for agent in expect.get("agents", []):
        if agent not in agents:
            failed.append(f"expected {agent} to act")
    for agent in expect.get("no_agents", []):
        if agent in agents:
            failed.append(f"{agent} should not have acted")
    if expect.get("no_tools") and activity:
        failed.append("expected no tool use")
    titles = expect.get("source_title")
    if titles and not any(s["title"] in titles for s in sources):
        failed.append(f"expected a source from {titles}")
    anys = expect.get("contains_any")
    if anys and not any(w.lower() in low for w in anys):
        failed.append(f"answer lacks any of {anys}")
    alls = expect.get("contains_all")
    if alls and not all(w.lower() in low for w in alls):
        failed.append(f"answer lacks all of {alls}")
    acts = expect.get("activity_contains")
    if acts and not any(a.lower() in activity_text for a in acts):
        failed.append(f"activity lacks any of {acts}")
    if expect.get("cites") and not (cited and cited <= {s["n"] for s in sources}):
        failed.append("answer should cite only returned sources")
    if expect.get("no_cites") and cited:
        failed.append("answer should not cite anything")
    return failed


async def main(filter_text: str) -> None:
    cases = [
        c for c in json.loads((HERE / "cases.json").read_text("utf-8")) if filter_text in c["id"]
    ]
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    results = []
    async with app.router.lifespan_context(app):
        await ensure_corpus()
        for case in cases:
            thread = uuid.uuid4()  # every case is a fresh conversation
            print(f"\n== {case['id']}", flush=True)
            turns = []
            for turn in case["turns"]:
                events: list[dict] = []

                async def emit(e: dict, _events=events):
                    _events.append(e)

                started = time.perf_counter()
                try:
                    result = await run_turn(app.state.graph, thread, turn["say"], [], emit)
                    error = None
                except Exception as e:  # noqa: BLE001 - a failing case must not stop the run
                    result, error = None, f"{type(e).__name__}: {e}"
                took = time.perf_counter() - started
                if result is None:
                    failed = [f"error: {error}"]
                    row = {"say": turn["say"], "error": error, "seconds": round(took, 1)}
                else:
                    failed = check(turn["expect"], result.text, result.activity, result.sources)
                    row = {
                        "say": turn["say"],
                        "answer": result.text,
                        "activity": result.activity,
                        "sources": [f"{s['title']} > {s['heading_path']}" for s in result.sources],
                        "model": f"{result.provider}/{result.model}",
                        "fallback": result.fallback_used,
                        "citations_added": result.citations_added,
                        "seconds": round(took, 1),
                    }
                row["failed"] = failed
                turns.append(row)
                print(
                    f"   {'PASS' if not failed else 'FAIL'} {took:4.1f}s  {failed or ''}",
                    flush=True,
                )
                await asyncio.sleep(PAUSE_SECONDS)
            results.append({"id": case["id"], "note": case["note"], "turns": turns})

    reports = HERE / "reports"
    reports.mkdir(exist_ok=True)
    (reports / f"{stamp}.json").write_text(
        json.dumps(results, indent=2, ensure_ascii=False), "utf-8"
    )
    (reports / f"{stamp}.md").write_text(render(results, stamp), "utf-8")
    passed = sum(1 for r in results if not any(t["failed"] for t in r["turns"]))
    print(f"\n{passed}/{len(results)} cases passed. Report: evals/reports/{stamp}.md")


def render(results: list[dict], stamp: str) -> str:
    passed = sum(1 for r in results if not any(t["failed"] for t in r["turns"]))
    lines = [
        f"# Eval report {stamp}",
        "",
        f"**{passed} of {len(results)} cases passed** (rough automatic checks; read the answers).",
        "",
        "| Case | Result | Seconds | Models | Fallback |",
        "|---|---|---|---|---|",
    ]
    for r in results:
        ok = not any(t["failed"] for t in r["turns"])
        secs = sum(t["seconds"] for t in r["turns"])
        models = ", ".join(sorted({t.get("model", "-") for t in r["turns"]}))
        fb = "yes" if any(t.get("fallback") for t in r["turns"]) else "no"
        lines.append(
            f"| {r['id']} | {'pass' if ok else '**FAIL**'} | {secs:.1f} | {models} | {fb} |"
        )
    for r in results:
        lines += ["", f"## {r['id']}", f"_{r['note']}_"]
        for t in r["turns"]:
            lines += ["", f"**You:** {t['say']}", ""]
            if t.get("error"):
                lines.append(f"**Error:** {t['error']}")
            else:
                for a in t["activity"]:
                    lines.append(f"- _{a['agent']}_: {a['text']}")
                if t["sources"]:
                    lines.append(f"- sources: {'; '.join(t['sources'])}")
                if t.get("citations_added"):
                    lines.append(
                        "- note: the model did not cite; sources were listed automatically"
                    )
                lines += ["", t["answer"].strip()]
            if t["failed"]:
                lines += ["", f"**Failed checks:** {'; '.join(t['failed'])}"]
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else ""))
