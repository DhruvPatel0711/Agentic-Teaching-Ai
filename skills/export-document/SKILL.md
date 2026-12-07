---
name: export-document
description: Turns finished written content into a downloadable Word (.docx), PDF or Markdown file with real headings, lists, tables and page numbers. Use when the learner asks for a study guide, notes, summary, report, handout, cheat sheet, worksheet or "a PDF / Word file" they can keep. Not for slides or spreadsheets.
license: Apache-2.0
compatibility: Needs Python with python-docx. PDF output needs LibreOffice (soffice) and falls back to a plain PDF without it.
metadata:
  version: "1.0"
---

# Export a document

You write the content as a small JSON spec. The script lays it out. Never write layout code.

## Steps

1. Write the content first (accurate, specific, in the learner's level). Keep to what the conversation and materials support.
2. Build the spec (shape below) and call `run_skill_script` with `script: "render.py"` and `spec`.
3. Tell the learner in one or two sentences what the file covers. Do not paste its text.

## Spec

```json
{
  "format": "docx",
  "title": "TCP handshake: study guide",
  "subtitle": "Prepared for revision",
  "sections": [
    {"heading": "The idea", "blocks": [
      {"type": "p", "text": "A TCP connection opens with three messages."},
      {"type": "bullets", "items": ["SYN", "SYN-ACK", "ACK"]},
      {"type": "table", "header": ["Step", "Who"], "rows": [["SYN", "client"], ["SYN-ACK", "server"]]}
    ]}
  ]
}
```

- `format`: `docx` (default), `pdf` or `markdown`.
- Block types: `p`, `bullets`, `numbered`, `table` (`header`, `rows`), `quote`, `code`, `equation` (`latex`, a formula such as `x=\frac{-b\pm\sqrt{b^2-4ac}}{2a}`, drawn centred as a picture).
- In `text` and `items`, `**bold**`, `*italic*` and `` `code` `` work.
- At most about 12 sections, 8 to 12 short blocks each. Table cells are short phrases.

## Rules that keep it professional

- One idea per paragraph; headings say what the section says, not "Introduction".
- Use real bullets and tables; never type bullet characters or align with spaces.
- Put formulas in `equation` blocks as LaTeX (basic TeX: fractions, roots, sums, Greek letters, sub/superscripts). Inside sentences keep maths plain (x^2).
- Write numbers with their units. Spell out acronyms once.
- Do not claim sources you were not given.

See `references/layout.md` for the exact styles used.
