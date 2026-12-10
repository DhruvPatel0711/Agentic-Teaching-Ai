Block calculator (the learner's numbers in, exact results out)
- Inputs are input variables with a sensible `initialValue`, `min`, `max`, `step` and a `unit` (₹ a month, % a year, years, tries). Use `type: "integer"` for counts.
- Every number the learner might want to change (an amount, a rate, a chance per try, a count, a time) is an input with a control, even when the question names a value: start it at that value. Never write such a number as a fixed derived variable.
- Every result is a `role: "derived"` variable with an `expression`. You write formulas, never numbers you worked out yourself: the engine computes them exactly. Split long formulas into named steps (a monthly rate, a number of months, the final value), each its own derived variable.
- Formulas use numbers, variable ids, `+ - * / ^`, comparisons, `cond ? a : b` and the functions min max abs round floor ceil sqrt exp ln log10 fact nCr. Write `*` between a number and a name. A result that may not exist ends with `: 1/0` so it shows as unavailable.
- `overlays.controls`: a `number` control for each amount the learner types (money, rates, counts); at most ONE `slider`, for the quantity worth sweeping (usually the time or the probability).
- `overlays.metricCards`: 2 to 4 cards for the answers, the most important first. Money uses `format: "money"` with `currency` (₹, $, €, £) and `precision: 0`; a probability uses `format: "percent"`; other numbers `decimal` with a `precision`.
- `overlays.plots`: one chart of the result over time or over the possible counts. Its axis limits may name variables, so it rescales: `xMax` is the time or count input, `yMax` a derived variable a little above the largest value (for example `fv*1.1`). Curves are expressions in `x`; for counts use `round(x)` so the chart steps.
- `overlays.tables`: one table of the main curve at 5 to 10 chosen `xs`, with `xLabel` (Year, Successes) and the same `format` and `currency` as the main card.
- No elements and no stage.
