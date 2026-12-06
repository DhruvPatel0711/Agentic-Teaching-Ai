"""Turn a finished write-up into a file: Markdown, Word, PDF or PowerPoint.

The model writes plain Markdown (or a list of slides); this module only lays it out. Supported
Markdown: # headings, - and 1. lists, > quotes, ``` code, **bold**, *italic*, `code`, pipe tables.
"""

import io
import re
from dataclasses import dataclass

FORMATS = {
    "markdown": ("md", "text/markdown"),
    "docx": ("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    "pdf": ("pdf", "application/pdf"),
    "pptx": ("pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"),
}


@dataclass
class Block:
    kind: str  # h1 h2 h3 p li oli quote code table
    text: str = ""
    rows: list[list[str]] | None = None


def blocks(markdown: str) -> list[Block]:
    out: list[Block] = []
    lines = markdown.replace("\r\n", "\n").split("\n")
    i = 0
    while i < len(lines):
        line = lines[i].rstrip()
        if line.startswith("```"):
            code = []
            i += 1
            while i < len(lines) and not lines[i].startswith("```"):
                code.append(lines[i])
                i += 1
            out.append(Block("code", "\n".join(code)))
        elif m := re.match(r"(#{1,3})\s+(.*)", line):
            out.append(Block(f"h{len(m.group(1))}", m.group(2).strip()))
        elif re.match(r"\s*[-*+]\s+", line):
            out.append(Block("li", re.sub(r"^\s*[-*+]\s+", "", line)))
        elif re.match(r"\s*\d+[.)]\s+", line):
            out.append(Block("oli", re.sub(r"^\s*\d+[.)]\s+", "", line)))
        elif line.startswith(">"):
            out.append(Block("quote", line.lstrip("> ").strip()))
        elif line.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-{2,}:?", c) for c in cells):
                    rows.append(cells)
                i += 1
            i -= 1
            out.append(Block("table", rows=rows))
        elif line.strip():
            out.append(Block("p", line.strip()))
        i += 1
    return out


def _runs(text: str) -> list[tuple[str, bool, bool, bool]]:
    """Split inline Markdown into (text, bold, italic, code) runs."""
    parts = re.split(r"(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)", text)
    runs = []
    for p in parts:
        if not p:
            continue
        if p.startswith("**") and p.endswith("**") and len(p) > 4:
            runs.append((p[2:-2], True, False, False))
        elif p.startswith("`") and p.endswith("`") and len(p) > 2:
            runs.append((p[1:-1], False, False, True))
        elif p.startswith("*") and p.endswith("*") and len(p) > 2:
            runs.append((p[1:-1], False, True, False))
        else:
            runs.append((p, False, False, False))
    return runs


def _plain(text: str) -> str:
    return "".join(r[0] for r in _runs(text))


def to_docx(title: str, markdown: str) -> bytes:
    from docx import Document

    doc = Document()
    doc.add_heading(title, 0)
    for b in blocks(markdown):
        if b.kind in ("h1", "h2", "h3"):
            doc.add_heading(_plain(b.text), int(b.kind[1]))
        elif b.kind in ("li", "oli", "p", "quote"):
            style = {"li": "List Bullet", "oli": "List Number", "quote": "Quote"}.get(b.kind)
            para = doc.add_paragraph(style=style)
            for text, bold, italic, code in _runs(b.text):
                run = para.add_run(text)
                run.bold, run.italic = bold or None, italic or None
                if code:
                    run.font.name = "Consolas"
        elif b.kind == "code":
            para = doc.add_paragraph()
            run = para.add_run(b.text)
            run.font.name = "Consolas"
        elif b.kind == "table" and b.rows:
            width = max(len(r) for r in b.rows)
            table = doc.add_table(rows=len(b.rows), cols=width, style="Table Grid")
            for r, row in enumerate(b.rows):
                for c, cell in enumerate(row):
                    table.cell(r, c).text = _plain(cell)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


_PDF_SYMBOLS = {  # the PDF's built-in fonts only cover Latin-1; spell the rest out
    "≤": "<=", "≥": ">=", "≠": "!=", "≈": "~", "→": "->", "←": "<-", "×": "x", "÷": "/",
    "−": "-", "–": "-", "—": "-", "‘": "'", "’": "'", "“": '"', "”": '"', "…": "...",
    "•": "-", "π": "pi", "θ": "theta", "α": "alpha", "β": "beta", "λ": "lambda", "μ": "mu",
    "σ": "sigma", "Δ": "Delta", "∑": "sum", "√": "sqrt", "∞": "infinity", "²": "^2", "³": "^3",
}  # fmt: skip


def _latin(text: str) -> str:
    for k, v in _PDF_SYMBOLS.items():
        text = text.replace(k, v)
    return text.encode("latin-1", "replace").decode("latin-1")


def to_pdf(title: str, markdown: str) -> bytes:
    from fpdf import FPDF

    pdf = FPDF()
    pdf.set_auto_page_break(True, 18)
    pdf.add_page()
    width = pdf.w - pdf.l_margin - pdf.r_margin

    def write(text: str, size=11, style="", font="Helvetica", indent=0.0, gap=2.0):
        pdf.set_font(font, style, size)
        pdf.set_x(pdf.l_margin + indent)
        pdf.multi_cell(width - indent, size * 0.5, _latin(text), new_x="LMARGIN", new_y="NEXT")
        pdf.ln(gap)

    write(title, 20, "B", gap=4)
    for b in blocks(markdown):
        if b.kind in ("h1", "h2", "h3"):
            write(_plain(b.text), {"h1": 16, "h2": 14, "h3": 12}[b.kind], "B", gap=2)
        elif b.kind == "li":
            write("- " + _plain(b.text), indent=5, gap=1)
        elif b.kind == "oli":
            write("* " + _plain(b.text), indent=5, gap=1)
        elif b.kind == "quote":
            write(_plain(b.text), style="I", indent=8)
        elif b.kind == "code":
            write(b.text, 9, font="Courier", indent=4)
        elif b.kind == "table" and b.rows:
            for row in b.rows:
                write(
                    "  |  ".join(_plain(c) for c in row), 10, "B" if row is b.rows[0] else "", gap=1
                )
            pdf.ln(2)
        else:
            write(_plain(b.text))
    return bytes(pdf.output())


def to_pptx(title: str, slides: list[dict]) -> bytes:
    """slides: [{title, bullets[], notes?}] - a title slide first, then one slide each."""
    from pptx import Presentation

    prs = Presentation()
    first = prs.slides.add_slide(prs.slide_layouts[0])
    first.shapes.title.text = title
    if len(first.placeholders) > 1:
        first.placeholders[1].text = ""
    for s in slides:
        slide = prs.slides.add_slide(prs.slide_layouts[1])
        slide.shapes.title.text = _plain(str(s.get("title", "")))[:90]
        frame = slide.placeholders[1].text_frame
        bullets = [_plain(str(b)) for b in s.get("bullets", [])][:7] or [""]
        frame.text = bullets[0]
        for text in bullets[1:]:
            frame.add_paragraph().text = text
        if s.get("notes"):
            slide.notes_slide.notes_text_frame.text = str(s["notes"])
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


def slides_to_markdown(title: str, slides: list[dict]) -> str:
    lines = [f"# {title}", ""]
    for s in slides:
        lines += [f"## {s.get('title', '')}", ""] + [f"- {b}" for b in s.get("bullets", [])] + [""]
    return "\n".join(lines)


def render(fmt: str, title: str, markdown: str = "", slides: list[dict] | None = None) -> bytes:
    if fmt == "pptx":
        return to_pptx(title, slides or [])
    if fmt == "docx":
        return to_docx(title, markdown)
    if fmt == "pdf":
        return to_pdf(title, markdown)
    if fmt == "markdown":
        return f"# {title}\n\n{markdown}".encode()
    raise ValueError(f"unknown format {fmt}")
