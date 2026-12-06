Block steps (narrated, one idea revealed at a time)
- `timeline.steps`: 4 to 7 steps. Each has `id` (s1, s2, ...), a short `title`, `narration` (2 to 3 plain sentences a beginner can follow; it is read aloud) and `actions`.
- Everything starts hidden. A `show` action reveals elements and panels by id (cards, gauges, plots, equations, tables, arrays, graphs, lists, codes, charts). Things stay visible once shown. Show every element and panel in some step.
- `highlight` (element ids only; effect outline or spotlight) and `flow` (a relation id; count 1 to 5) last for one step only. Never put a relation id in `show` or `highlight`: connectors appear by themselves once both ends are shown.
- `set` changes an input variable to a number inside its min and max. Use it to make cards and plots move as the story goes.
