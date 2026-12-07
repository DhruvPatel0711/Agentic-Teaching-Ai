"""Render a deck spec (JSON on stdin) to a 16:9 pptx in the folder given as argv[1]."""

import json
import re
import sys
from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Emu, Inches, Pt

INK = RGBColor(0x14, 0x14, 0x14)
MUTED = RGBColor(0x66, 0x66, 0x66)
ACCENT = RGBColor(0xC2, 0x41, 0x0C)  # the app accent: one orange, everything else grey
MAX_SLIDES = 30


def clean(text: str) -> str:
    return re.sub(r"[*`_#]", "", str(text)).strip()


def style_run(run, size: float, bold=False, color=INK) -> None:
    run.font.name = "Calibri"
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color


def fit_size(items: list[str], base: float) -> float:
    longest = max((len(i) for i in items), default=0)
    count = len(items)
    size = base
    if count > 4 or longest > 60:
        size -= 4
    if count > 5 or longest > 90:
        size -= 3
    return max(size, 18)


def equation_png(latex: str, size: int = 20) -> bytes | None:
    """A LaTeX formula as a transparent PNG (matplotlib's maths renderer); None if it cannot be drawn."""
    try:
        import io

        import matplotlib

        matplotlib.use("Agg")
        from matplotlib import pyplot as plt

        fig = plt.figure(figsize=(0.01, 0.01))
        fig.text(0, 0, "$" + latex.strip().strip("$") + "$", fontsize=size)
        buf = io.BytesIO()
        fig.savefig(buf, format="png", dpi=220, transparent=True, bbox_inches="tight", pad_inches=0.05)
        plt.close(fig)
        return buf.getvalue()
    except Exception:  # noqa: BLE001 - a formula the renderer rejects falls back to plain text
        return None


def add_notes(slide, notes) -> None:
    if notes:
        slide.notes_slide.notes_text_frame.text = clean(notes)


def main() -> None:
    spec = json.loads(sys.stdin.buffer.read().decode("utf-8"))  # stdin text mode would use the Windows code page
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
    title_layout, content_layout = prs.slide_layouts[0], prs.slide_layouts[5]  # title; title only
    deck_title = clean(spec.get("title") or "Untitled")

    first = prs.slides.add_slide(title_layout)
    first.shapes.title.text = deck_title
    for p in first.shapes.title.text_frame.paragraphs:
        for r in p.runs:
            style_run(r, 44, True)
    if len(first.placeholders) > 1:
        sub = first.placeholders[1]
        sub.text = clean(spec.get("subtitle") or "")
        for p in sub.text_frame.paragraphs:
            for r in p.runs:
                style_run(r, 20, color=MUTED)

    tables = bullets = equations = 0
    for s in list(spec.get("slides") or [])[:MAX_SLIDES]:
        slide = prs.slides.add_slide(content_layout)
        title = slide.shapes.title
        title.left, title.top, title.width, title.height = Inches(0.8), Inches(0.5), Inches(11.7), Inches(1.1)
        title.text = clean(s.get("title") or "")[:90]
        for p in title.text_frame.paragraphs:
            p.alignment = 1  # left
            for r in p.runs:
                style_run(r, 36, True)
        bar = slide.shapes.add_shape(1, Inches(0.8), Inches(1.6), Inches(1.2), Emu(38100))
        bar.fill.solid()
        bar.fill.fore_color.rgb = ACCENT
        bar.line.fill.background()

        items = [clean(b) for b in (s.get("bullets") or [])][:7]
        if items:
            box = slide.shapes.add_textbox(Inches(0.8), Inches(1.9), Inches(11.7), Inches(4.9))
            tf = box.text_frame
            tf.word_wrap = True
            size = fit_size(items, 32)
            for i, text in enumerate(items):
                p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
                p.space_after = Pt(16)
                r = p.add_run()
                r.text = "•  " + text  # shortcut: typed bullet; python-pptx has no list API
                style_run(r, size)
                bullets += 1
        if s.get("equation"):
            png = equation_png(str(s["equation"]), 28)
            if png:
                import io

                top = Inches(1.9 if not items else 4.6)
                from PIL import Image

                px = Image.open(io.BytesIO(png)).width
                slide.shapes.add_picture(io.BytesIO(png), Inches(0.8), top, width=Inches(min(11.5, px / 220)))
                equations += 1
            else:
                box = slide.shapes.add_textbox(Inches(0.8), Inches(4.6), Inches(11.7), Inches(1))
                box.text_frame.text = str(s["equation"])
        t = s.get("table")
        if t and (t.get("rows") or t.get("header")):
            header = [clean(h) for h in t.get("header") or []]
            rows = [[clean(c) for c in r] for r in (t.get("rows") or [])][:8]
            cols = max([len(header)] + [len(r) for r in rows] or [1])
            top = Inches(1.9 if not items else 4.3)
            shape = slide.shapes.add_table(
                len(rows) + (1 if header else 0), cols, Inches(0.8), top, Inches(11.7), Inches(0.6) * (len(rows) + 1)
            )  # fmt: skip
            grid = shape.table
            for c_i, h in enumerate(header):
                grid.cell(0, c_i).text = h
                for p in grid.cell(0, c_i).text_frame.paragraphs:
                    for r in p.runs:
                        style_run(r, 20, True, RGBColor(0xFF, 0xFF, 0xFF))
                grid.cell(0, c_i).fill.solid()
                grid.cell(0, c_i).fill.fore_color.rgb = ACCENT
            for r_i, row in enumerate(rows):
                for c_i, value in enumerate(row):
                    cell = grid.cell(r_i + (1 if header else 0), c_i)
                    cell.text = value
                    cell.fill.solid()
                    cell.fill.fore_color.rgb = RGBColor(0xF4, 0xF4, 0xF4) if r_i % 2 == 0 else RGBColor(0xFF, 0xFF, 0xFF)
                    for p in cell.text_frame.paragraphs:
                        for r in p.runs:
                            style_run(r, 20)
            tables += 1
        add_notes(slide, s.get("notes"))

    path = out_dir / (re.sub(r"[^A-Za-z0-9 _-]", "", deck_title).strip().replace(" ", "-")[:60] or "deck")
    path = path.with_suffix(".pptx")
    prs.save(path)
    check = Presentation(str(path))  # reopen: proves the file is valid
    notes = sum(1 for sl in check.slides if sl.has_notes_slide and sl.notes_slide.notes_text_frame.text)
    print(json.dumps({"file": path.name, "format": "pptx", "checks": {"slides": len(check.slides), "tables": tables, "bullets": bullets, "with_notes": notes, "equations": equations, "bytes": path.stat().st_size}}))


if __name__ == "__main__":
    main()
