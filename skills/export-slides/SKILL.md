---
name: export-slides
description: Builds a downloadable PowerPoint (.pptx) deck from a list of slides, with a title slide, readable bullet slides, tables and speaker notes. Use when the learner asks for slides, a deck, a presentation or "a PowerPoint". Not for Word documents or spreadsheets.
license: Apache-2.0
compatibility: Needs Python with python-pptx.
metadata:
  version: "1.0"
---

# Export a slide deck

You write the slides as a JSON spec. The script lays them out 16:9. Never write layout code.

## Steps

1. Plan the story first: one idea per slide, 5 to 9 content slides, the answer or takeaway on the last slide.
2. Call `run_skill_script` with `script: "render.py"` and the spec.
3. Say in one or two sentences what the deck covers and offer one change. Do not paste the slides.

## Spec

```json
{
  "title": "How TCP opens a connection",
  "subtitle": "Revision deck",
  "slides": [
    {"title": "Three messages, one agreement", "bullets": ["SYN: client proposes a number", "SYN-ACK: server agrees and proposes its own", "ACK: client confirms"], "notes": "Say why both sides need their own sequence number."},
    {"title": "Who sends what", "table": {"header": ["Step", "Who"], "rows": [["SYN", "client"], ["SYN-ACK", "server"]]}}
  ]
}
```

## Rules that keep it readable

- Slide title: a full claim under 9 words ("Both sides pick a number"), not a topic ("TCP").
- At most 5 bullets, each under 12 words, no sub-bullets, no full stops at the end.
- A table has at most 6 rows and 4 columns; split bigger tables across slides.
- Put the explanation in `notes` (speaker notes), not on the slide.
- Plain text only in titles and bullets: no markdown symbols. A slide may carry one formula in `equation` as LaTeX (for example `E=mc^2`), drawn as a picture.
- Do not invent statistics or sources.

Pitfalls the script already handles (do not work around them): the canvas is 13.333 x 7.5 inches, bullets use real list formatting, text is shrunk to fit, every slide gets a title.
