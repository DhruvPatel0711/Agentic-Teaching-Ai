import shutil

import httpx
import pytest

from app import skills
from app.agent import tools
from app.main import app

DOC = {
    "format": "docx",
    "title": "TCP: study guide",
    "sections": [
        {
            "heading": "The idea",
            "blocks": [
                {"type": "p", "text": "A **TCP** connection opens with three messages."},
                {"type": "bullets", "items": ["SYN", "SYN-ACK", "ACK"]},
                {"type": "table", "header": ["Step", "Who"], "rows": [["SYN", "client"]]},
            ],
        }
    ],
}
DECK = {
    "title": "How TCP opens",
    "slides": [
        {"title": "Three messages", "bullets": ["SYN", "SYN-ACK", "ACK"], "notes": "Say why."},
        {
            "title": "Who sends what",
            "table": {"header": ["Step", "Who"], "rows": [["SYN", "client"]]},
        },
    ],
}
SHEET = {
    "format": "xlsx",
    "title": "Plan",
    "sheets": [
        {
            "name": "Plan",
            "columns": [{"header": "Topic"}, {"header": "Hours", "format": "0.0"}],
            "rows": [["TCP", 2], ["DNS", 1.5]],
            "totals": {"Hours": "SUM"},
        }
    ],
}


def test_the_bundled_skills_are_valid_and_follow_the_standard():
    found = skills.discover()
    assert {"export-document", "export-slides", "export-spreadsheet"} <= set(found)
    for s in found.values():
        assert len(s.description) <= 1024 and s.scripts == ["scripts/render.py"]
    assert "export-slides" in skills.catalog(found)


def test_a_broken_skill_is_skipped_not_fatal(tmp_path):
    bad = tmp_path / "Bad_Name"
    bad.mkdir()
    (bad / "SKILL.md").write_text("---\nname: Bad_Name\ndescription: x\n---\nbody")
    mismatch = tmp_path / "folder-a"
    mismatch.mkdir()
    (mismatch / "SKILL.md").write_text("---\nname: other\ndescription: x\n---\nbody")
    ok = tmp_path / "fine-one"
    ok.mkdir()
    (ok / "SKILL.md").write_text(
        "---\nname: fine-one\ndescription: Does a thing. Use it.\n---\nbody"
    )
    assert list(skills.discover(tmp_path)) == ["fine-one"]


def test_resources_and_scripts_cannot_escape_the_skill():
    found = skills.discover()
    assert "not a resource" in skills.read_resource(found, "export-document", "../../.env")
    assert (
        "layout" in skills.read_resource(found, "export-document", "references/layout.md").lower()
    )
    assert "not a script" in skills.run_script(found, "export-document", "../../x.py", {}).message
    assert "No skill" in skills.load(found, "nope")


def test_document_skill_makes_a_real_word_file():
    r = skills.run_script(skills.discover(), "export-document", "render.py", DOC)
    assert r.ok and r.file_name and r.file_name.endswith(".docx"), r.message
    from docx import Document

    path = skills.EXPORTS_DIR / str(r.file_id) / r.file_name
    doc = Document(str(path))
    assert any(p.text == "The idea" for p in doc.paragraphs) and len(doc.tables) == 1


def test_document_skill_markdown_and_missing_pdf_engine_is_reported_honestly():
    md = skills.run_script(
        skills.discover(), "export-document", "render.py", {**DOC, "format": "markdown"}
    )
    assert md.ok and md.file_name and md.file_name.endswith(".md")
    pdf = skills.run_script(
        skills.discover(), "export-document", "render.py", {**DOC, "format": "pdf"}
    )
    if shutil.which("soffice") or any(
        __import__("pathlib").Path(p).exists()
        for p in (r"C:\Program Files\LibreOffice\program\soffice.exe",)
    ):
        assert pdf.ok and pdf.file_name and pdf.file_name.endswith(".pdf")
    else:
        assert not pdf.ok and "LibreOffice" in pdf.message


def test_slides_skill_makes_a_16x9_deck_with_notes():
    r = skills.run_script(skills.discover(), "export-slides", "render.py", DECK)
    assert r.ok, r.message
    from pptx import Presentation

    deck = Presentation(str(skills.EXPORTS_DIR / str(r.file_id) / str(r.file_name)))
    assert len(deck.slides) == 3 and deck.slide_width > deck.slide_height * 1.7
    assert deck.slides[1].notes_slide.notes_text_frame.text == "Say why."


def test_spreadsheet_skill_writes_real_formulas_and_blocks_csv_injection():
    r = skills.run_script(skills.discover(), "export-spreadsheet", "render.py", SHEET)
    assert r.ok, r.message
    from openpyxl import load_workbook

    ws = load_workbook(str(skills.EXPORTS_DIR / str(r.file_id) / str(r.file_name)))["Plan"]
    assert ws["B4"].value == "=SUM(B2:B3)" and ws.freeze_panes == "A2"
    spec = {
        **SHEET,
        "format": "csv",
        "sheets": [{**SHEET["sheets"][0], "rows": [['=HYPERLINK("x")', 1]]}],
    }
    c = skills.run_script(skills.discover(), "export-spreadsheet", "render.py", spec)
    text = (skills.EXPORTS_DIR / str(c.file_id) / str(c.file_name)).read_text(encoding="utf-8-sig")
    assert "'=HYPERLINK" in text and text.startswith("Topic,Hours")


async def test_a_tool_turn_runs_a_skill_and_emits_a_file_card(monkeypatch):
    seen: list[dict] = []
    ctx = tools.ToolContext({"messages": []}, seen.append)  # ty: ignore[invalid-argument-type]
    loaded = await tools.run_tool("load_skill", {"name": "export-slides"}, ctx)
    assert "render.py" in loaded.content
    out = await tools.run_tool(
        "run_skill_script", {"name": "export-slides", "script": "render.py", "spec": DECK}, ctx
    )
    card = next(e["card"] for e in seen if e.get("type") == "card")
    assert card["kind"] == "file" and card["name"].endswith(".pptx") and "download" in out.content
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        ok = await c.get(f"/api/files/{card['file_id']}/{card['name']}")
        assert ok.status_code == 200 and ok.content[:2] == b"PK"
        assert (
            await c.get(f"/api/files/{card['file_id']}/..%2F..%2Fpyproject.toml")
        ).status_code == 404
        assert (await c.get("/api/files/zzzzzzzzzzzz/x.pptx")).status_code == 404
    bad = await tools.run_tool(
        "run_skill_script", {"name": "export-slides", "script": "render.py", "spec": "no"}, ctx
    )
    assert "JSON object" in bad.content


def test_bad_spec_reports_the_script_error_instead_of_crashing():
    r = skills.run_script(skills.discover(), "export-spreadsheet", "render.py", {"sheets": []})
    assert not r.ok and "at least one sheet" in r.message


@pytest.fixture(autouse=True)
def _clean_exports():
    """Remove only the folders a test made, never the learner's real exports."""
    before = set(skills.EXPORTS_DIR.glob("*")) if skills.EXPORTS_DIR.exists() else set()
    yield
    for p in set(skills.EXPORTS_DIR.glob("*")) - before:
        shutil.rmtree(p, ignore_errors=True)


EQ = r"x=\frac{-b\pm\sqrt{b^2-4ac}}{2a}"


def test_equations_become_pictures_in_word_and_slides():
    doc = {
        **DOC,
        "sections": [{"heading": "Formula", "blocks": [{"type": "equation", "latex": EQ}]}],
    }
    r = skills.run_script(skills.discover(), "export-document", "render.py", doc)
    assert r.ok and '"equations": 1' in r.message, r.message
    deck = {"title": "Q", "slides": [{"title": "Quadratic formula", "equation": EQ}]}
    d = skills.run_script(skills.discover(), "export-slides", "render.py", deck)
    assert d.ok and '"equations": 1' in d.message, d.message


def test_a_formula_the_renderer_rejects_falls_back_to_text_without_failing():
    doc = {**DOC, "sections": [{"blocks": [{"type": "equation", "latex": r"\badcommand{"}]}]}
    assert skills.run_script(skills.discover(), "export-document", "render.py", doc).ok


@pytest.mark.skipif(
    not __import__("pathlib").Path(r"C:\Program Files\LibreOffice\program\soffice.exe").exists()
    and not shutil.which("soffice"),
    reason="needs LibreOffice",
)
def test_excel_totals_carry_their_calculated_values():
    r = skills.run_script(skills.discover(), "export-spreadsheet", "render.py", SHEET)
    assert r.ok and '"values_cached": true' in r.message, r.message
    from openpyxl import load_workbook

    path = str(skills.EXPORTS_DIR / str(r.file_id) / str(r.file_name))
    assert load_workbook(path)["Plan"]["B4"].value == "=SUM(B2:B3)"  # still a formula
    assert load_workbook(path, data_only=True)["Plan"]["B4"].value == 3.5  # and it has its value


def test_the_skill_tools_are_offered_to_the_model():
    base = {"materials": [], "pending_question": None, "lesson_elements": [], "lesson_steps": False}
    names = {t.name for t in tools.tools_for(base)}  # ty: ignore[invalid-argument-type]
    assert {"load_skill", "run_skill_script", "read_skill_resource"} <= names


def test_unicode_survives_the_trip_into_the_file():
    """Windows reads stdin in its code page unless told otherwise: curly quotes and arrows broke once."""  # noqa: E501
    from docx import Document
    from pptx import Presentation

    text = "Earth’s light‑dependent reactions → O₂, 25 °C, café"
    d = skills.run_script(
        skills.discover(), "export-document", "render.py", {**DOC, "title": text, "sections": []}
    )
    assert d.ok, d.message
    assert (
        Document(str(skills.EXPORTS_DIR / str(d.file_id) / str(d.file_name))).paragraphs[0].text
        == text
    )
    s = skills.run_script(
        skills.discover(),
        "export-slides",
        "render.py",
        {"title": "T", "slides": [{"title": text, "bullets": [text]}]},
    )
    deck = Presentation(str(skills.EXPORTS_DIR / str(s.file_id) / str(s.file_name)))
    assert deck.slides[1].shapes.title.text == text
