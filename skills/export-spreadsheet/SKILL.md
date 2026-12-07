---
name: export-spreadsheet
description: Builds a downloadable Excel workbook (.xlsx) or CSV file from tabular data, with formatted headers, number formats, frozen header row, filters and live SUM/AVERAGE formulas for totals. Use when the learner asks for a spreadsheet, Excel file, table of data, CSV, or to "put this in Excel". Not for Word or slides.
license: Apache-2.0
compatibility: Needs Python with openpyxl.
metadata:
  version: "1.0"
---

# Export a spreadsheet or CSV

You provide the data as JSON. The script formats it. Never write layout code.

## Steps

1. Decide the columns and rows. Every cell holds one value; no merged cells; one header row.
2. Call `run_skill_script` with `script: "render.py"` and the spec.
3. Say what is in each sheet in one or two sentences.

## Spec

```json
{
  "format": "xlsx",
  "title": "Study plan",
  "sheets": [
    {"name": "Plan",
     "columns": [
       {"header": "Topic", "width": 28},
       {"header": "Hours", "format": "0.0"},
       {"header": "Done", "format": "0%"}],
     "rows": [["TCP", 2, 0.5], ["DNS", 1.5, 1]],
     "totals": {"Hours": "SUM", "Done": "AVERAGE"}}
  ]
}
```

- `format`: `xlsx` (default) or `csv` (first sheet only).
- Column `format` is an Excel number format: `0`, `0.00`, `#,##0`, `0%`, `$#,##0.00`, `yyyy-mm-dd`.
- `totals` maps a column header to `SUM`, `AVERAGE`, `MIN`, `MAX` or `COUNT`; they become real formulas.
- A cell string starting with `=` is written as a formula (use only plain functions such as SUM, AVERAGE, IF, ROUND, INDEX, MATCH). Never type a computed result where a formula belongs.
- Percentages are fractions (0.5 shows 50%). Years and ids that are not quantities go in as text.

## Rules

- Units in the header ("Hours", "Revenue ($)"), not in cells.
- Say where numbers came from in an extra sheet called `Notes` if they are assumptions.
- Do not use XLOOKUP, FILTER, SORT, UNIQUE or other newer functions.
- CSV is UTF-8 with a byte-order mark so Excel reads accents; the script also blocks formula injection.
