"""Render a table spec (JSON on stdin) to xlsx or csv in the folder given as argv[1]."""

import csv
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

FUNCS = {"SUM", "AVERAGE", "MIN", "MAX", "COUNT"}
BAD_NAME = re.compile(r"[\[\]:*?/\\]")
HEADER_FILL = PatternFill("solid", fgColor="141414")  # monochrome header; orange marks totals
THIN = Side(style="thin", color="D9D9D9")
MAX_ROWS = 20000


def sheet_name(name: str, used: set[str]) -> str:
    base = BAD_NAME.sub("", str(name)).strip()[:31] or "Sheet"
    candidate, n = base, 2
    while candidate.lower() in used:
        candidate = f"{base[:28]} {n}"
        n += 1
    used.add(candidate.lower())
    return candidate


def csv_cell(value):
    """Stop a text cell from being run as a formula when opened in a spreadsheet."""
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@") and not re.fullmatch(r"-?[\d.,]+", value):
        return "'" + value
    return value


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


def with_cached_values(path: Path) -> bool:
    """openpyxl saves formulas without results, so viewers that do not calculate show blanks.
    Let LibreOffice calculate and save a copy; keep the copy only if every formula survived,
    every value is present and no formula is an error. Returns whether the file was replaced."""
    exe = soffice()
    if exe is None:
        return False
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(
            [exe, "--headless", "--calc", "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", tmp, str(path)],
            capture_output=True, timeout=120,
        )  # fmt: skip
        calculated = Path(tmp) / path.name
        if not calculated.exists():
            return False
        before, after = load_workbook(path), load_workbook(calculated)
        values = load_workbook(calculated, data_only=True)
        for ws in before.worksheets:
            if ws.title not in after.sheetnames:
                return False
            for row in ws.iter_rows():
                for cell in row:
                    if isinstance(cell.value, str) and cell.value.startswith("="):
                        kept = after[ws.title][cell.coordinate].value
                        got = values[ws.title][cell.coordinate].value
                        if not (isinstance(kept, str) and kept.startswith("=")) or got is None or str(got).startswith("#"):
                            return False
            if after[ws.title].freeze_panes != ws.freeze_panes:
                return False
        shutil.copyfile(calculated, path)
    return True


def main() -> None:
    spec = json.loads(sys.stdin.buffer.read().decode("utf-8"))  # stdin text mode would use the Windows code page
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    sheets = spec.get("sheets") or []
    if not sheets:
        print(json.dumps({"error": "spec needs at least one sheet"}))
        sys.exit(2)
    fmt = str(spec.get("format", "xlsx")).lower()
    base = re.sub(r"[^A-Za-z0-9 _-]", "", str(spec.get("title") or "table")).strip().replace(" ", "-")[:60] or "table"

    if fmt == "csv":
        first = sheets[0]
        path = out_dir / f"{base}.csv"
        with path.open("w", newline="", encoding="utf-8-sig") as fh:
            w = csv.writer(fh)
            w.writerow([csv_cell(str(c.get("header", ""))) for c in first.get("columns") or []])
            for row in (first.get("rows") or [])[:MAX_ROWS]:
                w.writerow([csv_cell(v) for v in row])
        print(json.dumps({"file": path.name, "format": "csv", "checks": {"rows": len(first.get("rows") or []), "bytes": path.stat().st_size}}))
        return

    wb = Workbook()
    wb.remove(wb.active)
    used: set[str] = set()
    formulas = 0
    for sh in sheets[:20]:
        ws = wb.create_sheet(sheet_name(sh.get("name", "Sheet"), used))
        cols = sh.get("columns") or []
        rows = (sh.get("rows") or [])[:MAX_ROWS]
        for c_i, col in enumerate(cols, 1):
            cell = ws.cell(row=1, column=c_i, value=str(col.get("header", "")))
            cell.font = Font(name="Arial", bold=True, color="FFFFFF", size=11)
            cell.fill = HEADER_FILL
            cell.alignment = Alignment(vertical="center", wrap_text=True)
            ws.column_dimensions[get_column_letter(c_i)].width = float(col.get("width") or max(12, min(40, len(str(col.get("header", ""))) + 4)))
        for r_i, row in enumerate(rows, 2):
            for c_i, value in enumerate(row, 1):
                cell = ws.cell(row=r_i, column=c_i, value=value)
                cell.font = Font(name="Arial", size=11)
                cell.border = Border(bottom=THIN)
                fmt_str = cols[c_i - 1].get("format") if c_i <= len(cols) else None
                if fmt_str:
                    cell.number_format = fmt_str
                if isinstance(value, str) and value.startswith("="):
                    formulas += 1
        last = len(rows) + 1
        totals = sh.get("totals") or {}
        if totals and rows:
            t_row = last + 1
            ws.cell(row=t_row, column=1, value="Total").font = Font(name="Arial", bold=True)
            for c_i, col in enumerate(cols, 1):
                func = str(totals.get(col.get("header"), "")).upper()
                if func in FUNCS:
                    letter = get_column_letter(c_i)
                    cell = ws.cell(row=t_row, column=c_i, value=f"={func}({letter}2:{letter}{last})")
                    cell.font = Font(name="Arial", bold=True)
                    if col.get("format"):
                        cell.number_format = col["format"]
                    cell.border = Border(top=Side(style="medium", color="C2410C"))
                    formulas += 1
        ws.freeze_panes = "A2"
        if cols and rows:
            ws.auto_filter.ref = f"A1:{get_column_letter(len(cols))}{last}"
    path = out_dir / f"{base}.xlsx"
    wb.save(path)

    cached = formulas > 0 and with_cached_values(path)
    check = load_workbook(path)  # reopen: proves the file is valid
    print(json.dumps({"file": path.name, "format": "xlsx", "checks": {"sheets": len(check.sheetnames), "formulas": formulas, "values_cached": cached, "bytes": path.stat().st_size}}))


if __name__ == "__main__":
    main()
