"""Render a document spec (JSON on stdin) to docx, pdf or markdown in the folder given as argv[1].

Prints one JSON line: {"file": name, "format": ..., "checks": {...}}.
"""

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

MAX_SECTIONS = 40
INLINE = re.compile(r"(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)")


def runs(text: str):
    for part in INLINE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            yield part[2:-2], True, False, False
        elif part.startswith("`") and part.endswith("`") and len(part) > 2:
            yield part[1:-1], False, False, True
        elif part.startswith("*") and part.endswith("*") and len(part) > 2:
            yield part[1:-1], False, True, False
        else:
            yield part, False, False, False


def plain(text: str) -> str:
    return "".join(r[0] for r in runs(text))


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


def soffice() -> str | None:
    for candidate in (
        os.environ.get("SOFFICE"),
        shutil.which("soffice"),
        r"C:\Program Files\LibreOffice\program\soffice.exe",
        "/usr/bin/soffice",
    ):
        if candidate and Path(candidate).exists():
            return candidate
    return None


def field(paragraph, instruction: str) -> None:
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    run = paragraph.add_run()
    for kind, text in (("begin", None), (None, instruction), ("end", None)):
        if kind:
            el = OxmlElement("w:fldChar")
            el.set(qn("w:fldCharType"), kind)
        else:
            el = OxmlElement("w:instrText")
            el.set(qn("xml:space"), "preserve")
            el.text = text
        run._r.append(el)


def shade(cell, hex_fill: str) -> None:
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    tc_pr = cell._tc.get_or_add_tcPr()
    shading = OxmlElement("w:shd")
    shading.set(qn("w:val"), "clear")
    shading.set(qn("w:color"), "auto")
    shading.set(qn("w:fill"), hex_fill)
    tc_pr.append(shading)


def light_borders(table) -> None:
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    pr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), "4")
        el.set(qn("w:color"), "D4D4D4")
        borders.append(el)
    pr.append(borders)


def build_docx(spec: dict, path: Path) -> dict:
    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Cm, Pt, RGBColor

    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = Cm(21), Cm(29.7)
    for side in ("left_margin", "right_margin", "top_margin", "bottom_margin"):
        setattr(section, side, Cm(2.2))
    section.different_first_page_header_footer = True

    normal = doc.styles["Normal"]
    normal.font.name, normal.font.size = "Calibri", Pt(11)
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.15
    ink = RGBColor(0x14, 0x14, 0x14)
    for name, size in (("Title", 22), ("Heading 1", 16), ("Heading 2", 13), ("Heading 3", 11.5)):
        style = doc.styles[name]
        style.font.name, style.font.size, style.font.bold = "Calibri", Pt(size), True
        style.font.color.rgb = ink
        style.paragraph_format.space_before = Pt(14 if name != "Title" else 0)
        style.paragraph_format.keep_with_next = True

    title = str(spec.get("title") or "Untitled")
    heading = doc.add_paragraph(title, style="Title")
    rule = OxmlElement("w:pBdr")  # one orange rule under the title: the only colour on the page
    bottom = OxmlElement("w:bottom")
    for k, v in (("w:val", "single"), ("w:sz", "12"), ("w:space", "4"), ("w:color", "C2410C")):
        bottom.set(qn(k), v)
    rule.append(bottom)
    heading._p.get_or_add_pPr().append(rule)
    if spec.get("subtitle"):
        sub = doc.add_paragraph()
        r = sub.add_run(str(spec["subtitle"]))
        r.font.size, r.font.color.rgb = Pt(12), RGBColor(0x66, 0x66, 0x66)

    # header (from page 2) and footer page number
    head = section.header.paragraphs[0]
    hr = head.add_run(title)
    hr.font.size, hr.font.color.rgb = Pt(9), RGBColor(0x88, 0x88, 0x88)
    for foot in (section.footer, section.first_page_footer):
        p = foot.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        field(p, "PAGE")

    headings = tables = bullets = equations = 0
    for sec in list(spec.get("sections") or [])[:MAX_SECTIONS]:
        if sec.get("heading"):
            doc.add_heading(plain(str(sec["heading"])), int(sec.get("level", 1)))
            headings += 1
        for b in sec.get("blocks") or []:
            kind = b.get("type", "p")
            if kind in ("p", "quote"):
                p = doc.add_paragraph(style="Quote" if kind == "quote" else None)
                for text, bold, italic, code in runs(str(b.get("text", ""))):
                    r = p.add_run(text)
                    r.bold, r.italic = bold or None, italic or None
                    if code:
                        r.font.name = "Consolas"
            elif kind in ("bullets", "numbered"):
                style = "List Bullet" if kind == "bullets" else "List Number"
                for item in b.get("items") or []:
                    p = doc.add_paragraph(style=style)
                    for text, bold, italic, code in runs(str(item)):
                        r = p.add_run(text)
                        r.bold, r.italic = bold or None, italic or None
                        if code:
                            r.font.name = "Consolas"
                    bullets += 1
            elif kind == "code":
                p = doc.add_paragraph()
                r = p.add_run(str(b.get("text", "")))
                r.font.name, r.font.size = "Consolas", Pt(9.5)
            elif kind == "equation":
                p = doc.add_paragraph()
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                png = equation_png(str(b.get("latex", "")))
                if png:
                    import io

                    from PIL import Image

                    px = Image.open(io.BytesIO(png)).width  # natural size: dpi 220
                    p.add_run().add_picture(io.BytesIO(png), width=min(Cm(15), int(px / 220 * 914400)))
                    equations += 1
                else:
                    r = p.add_run(str(b.get("latex", "")))
                    r.font.name = "Consolas"
            elif kind == "table":
                header = [str(h) for h in b.get("header") or []]
                rows = [[str(c) for c in row] for row in b.get("rows") or []]
                width = max([len(header)] + [len(r) for r in rows] or [1])
                doc.add_paragraph().paragraph_format.space_after = Pt(2)
                table = doc.add_table(rows=(1 if header else 0) + len(rows), cols=width)
                table.style = "Table Grid"
                light_borders(table)
                offset = 0
                if header:
                    for i, h in enumerate(header):
                        cell = table.cell(0, i)
                        cell.text = ""
                        run = cell.paragraphs[0].add_run(plain(h))
                        run.bold = True
                        shade(cell, "F2F2F2")
                    tr_pr = table.rows[0]._tr.get_or_add_trPr()
                    tr_pr.append(OxmlElement("w:tblHeader"))
                    offset = 1
                for r_i, row in enumerate(rows):
                    for c_i, value in enumerate(row):
                        table.cell(r_i + offset, c_i).text = plain(value)
                doc.add_paragraph()
                tables += 1
    doc.save(path)

    check = Document(str(path))  # reopen: proves the file is valid
    return {"paragraphs": len(check.paragraphs), "headings": headings, "tables": len(check.tables), "list_items": bullets, "equations": equations}


def build_markdown(spec: dict) -> str:
    out = [f"# {spec.get('title', 'Untitled')}", ""]
    if spec.get("subtitle"):
        out += [f"_{spec['subtitle']}_", ""]
    for sec in spec.get("sections") or []:
        if sec.get("heading"):
            out += ["#" * (1 + int(sec.get("level", 1))) + " " + str(sec["heading"]), ""]
        for b in sec.get("blocks") or []:
            kind = b.get("type", "p")
            if kind == "p":
                out += [str(b.get("text", "")), ""]
            elif kind == "quote":
                out += [f"> {b.get('text', '')}", ""]
            elif kind == "bullets":
                out += [f"- {i}" for i in b.get("items") or []] + [""]
            elif kind == "numbered":
                out += [f"{n}. {i}" for n, i in enumerate(b.get("items") or [], 1)] + [""]
            elif kind == "code":
                out += ["```", str(b.get("text", "")), "```", ""]
            elif kind == "equation":
                out += ["$$", str(b.get("latex", "")), "$$", ""]
            elif kind == "table":
                header = [str(h) for h in b.get("header") or []]
                if header:
                    out += ["| " + " | ".join(header) + " |", "|" + "---|" * len(header)]
                out += ["| " + " | ".join(str(c) for c in r) + " |" for r in b.get("rows") or []] + [""]
    return "\n".join(out)


def safe_name(title: str) -> str:
    name = re.sub(r"[^A-Za-z0-9 _-]", "", title).strip().replace(" ", "-")
    return (name or "document")[:60]


def main() -> None:
    spec = json.loads(sys.stdin.buffer.read().decode("utf-8"))  # stdin text mode would use the Windows code page
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    fmt = str(spec.get("format", "docx")).lower()
    base = safe_name(str(spec.get("title", "document")))
    if fmt == "markdown":
        path = out_dir / f"{base}.md"
        path.write_text(build_markdown(spec), encoding="utf-8")
        print(json.dumps({"file": path.name, "format": fmt, "checks": {"bytes": path.stat().st_size}}))
        return
    docx = out_dir / f"{base}.docx"
    checks = build_docx(spec, docx)
    if fmt == "pdf":
        exe = soffice()
        if exe is None:
            print(json.dumps({"error": "PDF needs LibreOffice, which is not installed. Offer the Word file instead."}))
            sys.exit(2)
        proc = subprocess.run(
            [exe, "--headless", "--convert-to", "pdf", "--outdir", str(out_dir), str(docx)],
            capture_output=True, text=True, timeout=120,
        )  # fmt: skip
        pdf = out_dir / f"{base}.pdf"
        if not pdf.exists():
            print(json.dumps({"error": f"PDF conversion failed: {proc.stderr[-200:]}"}))
            sys.exit(2)
        docx.unlink()
        checks["bytes"] = pdf.stat().st_size
        print(json.dumps({"file": pdf.name, "format": "pdf", "checks": checks}))
        return
    checks["bytes"] = docx.stat().st_size
    print(json.dumps({"file": docx.name, "format": "docx", "checks": checks}))


if __name__ == "__main__":
    main()
