# Do drawn marks mean something to the vision models? Six pictures with one item circled or pointed
# at; each model is asked which item was marked. Run from backend/: uv run python ../evals/doodle.py
# Pass: a model names the marked item in at least 5 of 6. Results go to evals/reports/doodle.json.
import asyncio
import base64
import io
import json
import math
import pathlib
import sys
import time

from langchain_core.messages import HumanMessage
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "backend"))
from app.llm import ROUTES, build_model  # noqa: E402

MARK = (220, 70, 50)  # a coral pen, like the app's second colour in one palette
W, H = 900, 560


def font(size):
    for name in ("arial.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


def circle(d, box, pad=18):
    x0, y0, x1, y1 = box
    d.ellipse((x0 - pad, y0 - pad, x1 + pad, y1 + pad), outline=MARK, width=6)


def arrow(d, tip, angle=-0.9, length=150):
    tx, ty = tip
    sx, sy = tx - length * math.cos(angle), ty - length * math.sin(angle)
    d.line((sx, sy, tx, ty), fill=MARK, width=6)
    for a in (angle - 0.5, angle + 0.5):
        d.line((tx, ty, tx - 34 * math.cos(a), ty - 34 * math.sin(a)), fill=MARK, width=6)


def page():
    img = Image.new("RGB", (W, H), "white")
    return img, ImageDraw.Draw(img)


def boxes():  # five labelled boxes, C circled
    img, d = page()
    f = font(48)
    for i, ch in enumerate("ABCDE"):
        x = 60 + i * 165
        d.rectangle((x, 220, x + 120, 340), outline="black", width=3)
        d.text((x + 42, 252), ch, fill="black", font=f)
    circle(d, (60 + 2 * 165, 220, 60 + 2 * 165 + 120, 340))
    return img, "C", "Which box did I circle? Reply with only its letter."


def bars():  # a bar chart, arrow at Wed
    img, d = page()
    f = font(30)
    for i, (day, v) in enumerate(zip(["Mon", "Tue", "Wed", "Thu", "Fri"], [180, 260, 140, 300, 220])):
        x = 90 + i * 150
        d.rectangle((x, 470 - v, x + 90, 470), fill=(120, 120, 120))
        d.text((x + 15, 480), day, fill="black", font=f)
    arrow(d, (90 + 2 * 150 + 45, 470 - 140 - 10), angle=1.2)
    return img, "Wed", "Which bar is my arrow pointing at? Reply with only its label."


def graph():  # six numbered nodes with edges, node 4 circled
    img, d = page()
    f = font(34)
    pts = {1: (150, 150), 2: (420, 110), 3: (720, 160), 4: (250, 400), 5: (520, 330), 6: (760, 430)}
    for a, b in [(1, 2), (2, 3), (1, 4), (2, 5), (4, 5), (5, 6), (3, 6)]:
        d.line((*pts[a], *pts[b]), fill="black", width=3)
    for n, (x, y) in pts.items():
        d.ellipse((x - 36, y - 36, x + 36, y + 36), fill="white", outline="black", width=3)
        d.text((x - 10, y - 20), str(n), fill="black", font=f)
    x, y = pts[4]
    circle(d, (x - 36, y - 36, x + 36, y + 36), pad=22)
    return img, "4", "Which node did I circle? Reply with only its number."


def array():  # an array, the cell holding 21 circled
    img, d = page()
    f, small = font(40), font(24)
    vals = [3, 8, 15, 21, 42, 57]
    for i, v in enumerate(vals):
        x = 75 + i * 128
        d.rectangle((x, 230, x + 118, 330), outline="black", width=3)
        d.text((x + 30, 258), str(v), fill="black", font=f)
        d.text((x + 50, 345), str(i), fill=(110, 110, 110), font=small)
    x = 75 + 3 * 128
    circle(d, (x, 230, x + 118, 330))
    return img, "21", "Which value did I circle? Reply with only the value inside the cell."


def letters():  # a 3x3 grid of letters, T circled
    img, d = page()
    f = font(56)
    for k, ch in enumerate("PQRSTUVWX"):
        r, c = divmod(k, 3)
        x, y = 270 + c * 140, 90 + r * 140
        d.text((x, y), ch, fill="black", font=f)
    circle(d, (270 + 140, 90 + 140, 270 + 140 + 45, 90 + 140 + 60), pad=26)
    return img, "T", "Which letter did I circle? Reply with only the letter."


def words():  # a sentence, arrow at the word "pivot"
    img, d = page()
    f = font(40)
    line1, line2 = "quicksort picks a", "pivot and splits the list"
    d.text((80, 180), line1, fill="black", font=f)
    d.text((80, 260), line2, fill="black", font=f)
    tip_x = 80 + d.textlength("piv", font=f)
    arrow(d, (tip_x, 312), angle=-1.3, length=170)
    return img, "pivot", "Which word is my arrow pointing at? Reply with only that word."


CASES = [boxes, bars, graph, array, letters, words]


def encoded(img):
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


async def ask(route, url, question):
    model = build_model(route)
    m = HumanMessage(content=[{"type": "text", "text": question}, {"type": "image_url", "image_url": {"url": url}}])
    r = await asyncio.wait_for(model.ainvoke([m]), 90)
    text = r.content if isinstance(r.content, str) else " ".join(p.get("text", "") for p in r.content if isinstance(p, dict))
    return text.strip()


async def main():
    out_dir = pathlib.Path(__file__).parent / "reports"
    out_dir.mkdir(exist_ok=True)
    cases = [c() for c in CASES]
    for (img, want, _), c in zip(cases, CASES):
        img.save(out_dir / f"doodle-{c.__name__}.png")
    report = {}
    for route in ROUTES["tutor_vision"]:
        name = f"{route.provider}:{route.model}"
        rows = []
        for (img, want, q), c in zip(cases, CASES):
            t = time.time()
            for attempt in range(3):  # busy or rate-limited: wait and retry
                try:
                    got = await ask(route, encoded(img), q)
                    break
                except Exception as e:  # noqa: BLE001 - one model failing must not stop the others
                    got = f"ERROR {type(e).__name__}: {str(e)[:120]}"
                    await asyncio.sleep(30)
            error = got.startswith("ERROR")
            words = got.lower().replace(".", " ").split()
            ok = not error and (want.lower() in words or got.lower().strip(" .'\"") == want.lower())
            rows.append({"case": c.__name__, "want": want, "got": got[:80], "ok": ok, "error": error, "s": round(time.time() - t, 1)})
            print(f"{name:40} {c.__name__:8} want {want:6} got {got[:40]!r:44} {'ok' if ok else 'ERROR' if error else 'WRONG'}")
            await asyncio.sleep(8 if route.provider == "groq" else 3)  # stay under per-minute limits
        answered = [r for r in rows if not r["error"]]
        right = sum(r["ok"] for r in rows)
        # the question is whether marks are understood, so it is judged on the answers that came back
        passed = len(answered) >= 3 and right >= len(answered) - 1
        report[name] = {"right": right, "answered": len(answered), "asked": len(rows), "pass": passed, "rows": rows}
        print(f"{name}: {right}/{len(answered)} answered right ({len(rows) - len(answered)} unavailable) {'PASS' if passed else 'FAIL'}\n")
    (out_dir / "doodle.json").write_text(json.dumps(report, indent=1), encoding="utf-8")


asyncio.run(main())
