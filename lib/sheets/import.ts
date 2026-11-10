/**
 * A Rahat sheet made from an uploaded Excel or CSV file (the sheet plan,
 * pull request 7; the owner's answer to Q4 of 9 November 2026), as an old
 * Word file becomes a Rahat document. What comes across: each visible
 * worksheet as a tab of the same name, its values, the formulas Rahat knows
 * (in Excel's own spelling, so they work out the same), the number formats
 * Rahat has (whole, decimals, grouped, per cent, dates), so a date or a per
 * cent still reads as one, and the columns' widths. What does not: charts,
 * colours, fonts, borders, merged cells (their words stay in the first cell),
 * hidden worksheets and comments. The original file stays in the Workspace,
 * beside the sheet.
 *
 * A formula Rahat cannot work out the same way keeps the last result Excel
 * saved with it, as a plain value: one that calls a function Rahat does not
 * know, names a worksheet that did not come across, points past row 1,000
 * or column AZ, or uses something Rahat does not read (a named range, a
 * table's column, a link to another file). What did not fit a sheet's
 * limits (10 tabs, 1,000 rows and 52 columns a tab, 5,000 characters a cell,
 * 2 MB in all) is left out, and the answer counts it all, so the page can
 * say so. Server only, as it loads exceljs.
 */

import type { Cell as ExcelCell, CellValue, Workbook, Worksheet } from "exceljs";
import { cellWords, eachCsvRow, openWorkbook } from "@/lib/documents/reading/sheet";
import { BODY_MAX_BYTES } from "@/lib/documents/rules";
import { cellName, columnName, MAX_COLS, MAX_ROWS } from "./address";
import { EXCEL_NUMBER_FORMATS, excelWidthPx } from "./excel";
import { dayNumber, type NumberFormat } from "./format";
import { MAX_FORMULA_CHARS, parseFormula, walk, writeFormula } from "./formula";
import { FUNCTIONS } from "./functions";
import { entryFromInput } from "./input";
import {
  checkSheet,
  DEFAULT_WIDTH,
  MAX_CELL_CHARS,
  MAX_TABS,
  MAX_WIDTH,
  MIN_WIDTH,
  newTabId,
  NEW_TAB_COLS,
  NEW_TAB_ROWS,
  nextTabName,
  tabNameProblem,
  type Cell,
  type Sheet,
  type Tab,
} from "./model";
import { ERROR_CODES } from "./values";

/** What did not come across as it was, for the page to say. */
export type ImportReport = {
  /** Worksheets past the tenth, and hidden ones. */
  tabsLeftOut: number;
  /** Rows past 1,000 or columns past AZ, on any tab. */
  linesLeftOut: boolean;
  /** Formulas Rahat cannot work out the same way, kept as their last results. */
  formulasAsValues: number;
  /** Cells with more than 5,000 characters, cut there. */
  cellsCut: number;
};

export type ImportResult = { ok: true; sheet: Sheet; report: ImportReport } | { ok: false; problem: "unreadable" | "too_large" };

const hasOwn = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);

/** Excel's own spelling of each number format Rahat has, and the usual ones Excel offers for the same look. */
const FORMATS_READ: ReadonlyMap<string, NumberFormat> = new Map<string, NumberFormat>([
  ...Object.entries(EXCEL_NUMBER_FORMATS).map(([nf, code]) => [code.toLowerCase(), nf as NumberFormat] as const),
  ["#,##0", "grouped"],
  ["#,##,##0", "grouped"],
  // Rahat groups whole numbers only, so a grouped number with decimals keeps its decimals instead.
  ["#,##0.0", "decimal1"],
  ["#,##0.00", "decimal2"],
  ["0.000", "decimal2"],
]);

/**
 * The number format Rahat has nearest to an Excel number format, if any:
 * Rahat's own and Excel's usual ones by name, any per cent, and any date
 * without a time of day. "General", currencies and the rest keep none, so
 * the number shows as it is.
 */
export function formatFromExcel(code: string | undefined): NumberFormat | undefined {
  if (!code) return undefined;
  const c = code.trim().toLowerCase();
  // Without quoted words, [Red] and [$₹-4009] sections, escaped characters and padding.
  const plain = c.replace(/"[^"]*"|\[[^\]]*\]|\\.|_.|\*./g, "").trim();
  const known = FORMATS_READ.get(c) ?? FORMATS_READ.get(plain);
  if (known) return known;
  if (plain.includes("%")) return /0\.0/.test(plain) ? "percent1" : "percent";
  const timeless = !/[hs]/.test(c.replace(/"[^"]*"/g, ""));
  if (timeless && /[dy]/.test(plain)) return "date";
  return undefined;
}

/**
 * A formula from an Excel file (without its "="), written as Rahat keeps it,
 * or null when Rahat could not work it out the same way and the cell keeps
 * its last result instead. Newer functions lose the "_xlfn." Excel's files
 * put before them. `tabNames` are the tabs that came across, in lower case.
 */
export function formulaFromExcel(text: string, tabNames: ReadonlySet<string>): string | null {
  // Outside the formula's quoted words only, as a quote inside them is doubled.
  const bare = text
    .split('"')
    .map((part, i) => (i % 2 === 0 ? part.replace(/_xl(?:fn|ws)\.(?=[A-Za-z])/gi, "") : part))
    .join('"');
  const typed = `=${bare}`;
  if (typed.length > MAX_FORMULA_CHARS) return null;
  const parsed = parseFormula(typed);
  if (!parsed.ok) return null;
  for (const n of walk(parsed.node)) {
    if (n.type === "call" && !hasOwn(FUNCTIONS, n.name)) return null;
    if ((n.type === "ref" || n.type === "range") && n.tab !== undefined && !tabNames.has(n.tab.toLowerCase())) return null;
  }
  const written = writeFormula(parsed.node);
  // A name Rahat does not know reads as #NAME?, and a cell past the limits as #REF!: neither was in the formula.
  const count = (s: string, code: string) => s.split(code).length - 1;
  for (const code of ["#NAME?", "#REF!"]) {
    if (count(written, code) > count(typed.toUpperCase(), code)) return null;
  }
  return written;
}

/**
 * A value from an Excel cell as a Rahat cell holds it, with the number format a date asks for.
 * An error Excel showed ("#N/A") comes back as a formula naming it, so IFERROR and SUM treat it
 * as an error, as Excel does, and not as words.
 */
function valueFromExcel(value: CellValue | undefined, report: ImportReport): { v?: Cell["v"]; f?: string; nf?: NumberFormat } {
  if (value === null || value === undefined) return {};
  if (typeof value === "number") return Number.isFinite(value) ? { v: value } : {};
  if (typeof value === "boolean") return { v: value };
  if (value instanceof Date) {
    // Excel's dates carry no time zone; exceljs reads them as UTC. A time of day stays as words, as Rahat keeps whole days only.
    const day = dayNumber(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
    if (day !== null && value.getUTCHours() === 0 && value.getUTCMinutes() === 0 && value.getUTCSeconds() === 0) return { v: day, nf: "date" };
    return words(cellWords(value), report);
  }
  if (typeof value === "string") return words(value, report);
  if (typeof value === "object" && "error" in value) {
    const code = ERROR_CODES.find((c) => c === value.error);
    return code ? { f: `=${code}` } : words(String(value.error), report);
  }
  if (typeof value === "object" && "result" in value) return valueFromExcel(value.result as CellValue, report);
  return words(cellWords(value), report);
}

function words(text: string, report: ImportReport): { v?: string } {
  if (text === "") return {};
  if (text.length > MAX_CELL_CHARS) {
    report.cellsCut += 1;
    return { v: text.slice(0, MAX_CELL_CHARS) };
  }
  return { v: text };
}

/** The tab's name as Rahat allows it: the worksheet's own, or the next "Sheet N" when Rahat cannot take it. */
function tabName(sheet: Sheet, wanted: string): string {
  return tabNameProblem(sheet, wanted) === null ? wanted.trim() : nextTabName(sheet);
}

/** One worksheet as a Rahat tab. */
function tabFromWorksheet(ws: Worksheet, id: string, name: string, tabNames: ReadonlySet<string>, report: ImportReport): Tab {
  const cells: Record<string, Cell> = {};
  let lastRow = 0;
  let lastCol = 0;
  ws.eachRow({ includeEmpty: false }, (row, r) => {
    row.eachCell({ includeEmpty: false }, (xc: ExcelCell, c) => {
      // A merged cell's words belong to its first cell only.
      if (xc.isMerged && xc.master.address !== xc.address) return;
      const value = xc.value;
      if (value === null || value === undefined || value === "") return;
      if (r > MAX_ROWS || c > MAX_COLS) {
        report.linesLeftOut = true;
        return;
      }
      let cell: Cell | null = null;
      const isFormula = typeof value === "object" && !(value instanceof Date) && ("formula" in value || "sharedFormula" in value);
      // An array formula fills many cells from one; Rahat keeps what it showed.
      const isArray = isFormula && "shareType" in value && value.shareType === "array";
      if (isFormula && !isArray) {
        const f = formulaFromExcel(xc.formula ?? "", tabNames);
        if (f !== null) cell = { f };
        else report.formulasAsValues += 1;
      } else if (isArray) report.formulasAsValues += 1;
      if (!cell) {
        const { v, f, nf: dateFormat } = valueFromExcel(value, report);
        // Excel saves what each formula showed, and exceljs reads an empty one ("") as no result at
        // all, so a formula with none stays an empty cell, as it looked in Excel; the file keeps it.
        if (f !== undefined) cell = { f };
        else if (v === undefined) return;
        else cell = { v };
        if (dateFormat) cell.s = { nf: dateFormat };
      }
      const nf = cell.s?.nf ?? (typeof cell.v === "string" ? undefined : formatFromExcel(xc.numFmt));
      if (nf) cell.s = { nf };
      cells[cellName({ row: r - 1, col: c - 1 })] = cell;
      lastRow = Math.max(lastRow, r);
      lastCol = Math.max(lastCol, c);
    });
  });
  const widths: Record<string, number> = {};
  const cols = Math.min(MAX_COLS, Math.max(NEW_TAB_COLS, lastCol));
  for (let c = 1; c <= cols; c += 1) {
    const column = ws.getColumn(c);
    if (column.hidden || typeof column.width !== "number" || !(column.width > 0)) continue;
    const px = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, excelWidthPx(column.width)));
    if (px !== DEFAULT_WIDTH) widths[columnName(c - 1)] = px;
  }
  return {
    id,
    name,
    rows: Math.min(MAX_ROWS, Math.max(NEW_TAB_ROWS, lastRow)),
    cols,
    cells,
    ...(Object.keys(widths).length > 0 ? { widths } : {}),
  };
}

/** An opened Excel workbook as a Rahat sheet: its visible worksheets, up to ten. */
export function sheetFromWorkbook(workbook: Pick<Workbook, "worksheets">, ids: () => string = newTabId): ImportResult {
  const visible = workbook.worksheets.filter((ws) => ws.state === "visible");
  const kept = visible.slice(0, MAX_TABS);
  const report: ImportReport = { tabsLeftOut: workbook.worksheets.length - kept.length, linesLeftOut: false, formulasAsValues: 0, cellsCut: 0 };
  if (kept.length === 0) return { ok: false, problem: "unreadable" };
  // Names first, so a formula naming another worksheet knows whether it came across.
  const sheet: Sheet = { type: "sheet", version: 1, tabs: [] };
  const named: { ws: Worksheet; id: string; name: string }[] = [];
  for (const ws of kept) {
    const id = ids();
    const name = tabName(sheet, ws.name);
    sheet.tabs.push({ id, name, rows: 1, cols: 1, cells: {} });
    named.push({ ws, id, name });
  }
  // Only a worksheet that kept its own name can be pointed at by its formulas' tab names.
  const tabNames = new Set(named.filter((n) => n.name === n.ws.name.trim()).map((n) => n.name.toLowerCase()));
  sheet.tabs = named.map((n) => tabFromWorksheet(n.ws, n.id, n.name, tabNames, report));
  return finished(sheet, report);
}

/** A CSV file's rows as a Rahat sheet of one tab: each field read as if typed, so numbers, dates and per cents read as such. */
export function sheetFromCsvRows(rows: readonly string[][], moreRows = false, ids: () => string = newTabId): ImportResult {
  const report: ImportReport = { tabsLeftOut: 0, linesLeftOut: moreRows, formulasAsValues: 0, cellsCut: 0 };
  const cells: Record<string, Cell> = {};
  let lastRow = 0;
  let lastCol = 0;
  rows.slice(0, MAX_ROWS).forEach((fields, r) => {
    if (fields.length > MAX_COLS && fields.slice(MAX_COLS).some((f) => f !== "")) report.linesLeftOut = true;
    fields.slice(0, MAX_COLS).forEach((field, c) => {
      if (field === "") return;
      let cell: Cell | null;
      // An apostrophe in a CSV file is part of the words, as Excel reads it.
      if (field.startsWith("'")) cell = { v: words(field, report).v };
      else if (field.startsWith("=")) {
        const f = formulaFromExcel(field.slice(1), new Set());
        if (f === null) report.formulasAsValues += 1;
        cell = f === null ? { v: words(field, report).v } : { f };
      } else {
        const entry = entryFromInput(field);
        cell = entry.cell;
        if (cell && typeof cell.v === "string" && cell.v.length > MAX_CELL_CHARS) cell = { v: words(cell.v, report).v };
        if (cell && entry.nf) cell = { ...cell, s: { nf: entry.nf } };
      }
      if (!cell) return;
      cells[cellName({ row: r, col: c })] = cell;
      lastRow = Math.max(lastRow, r + 1);
      lastCol = Math.max(lastCol, c + 1);
    });
  });
  const tab: Tab = { id: ids(), name: "Sheet 1", rows: Math.max(NEW_TAB_ROWS, lastRow), cols: Math.max(NEW_TAB_COLS, lastCol), cells };
  return finished({ type: "sheet", version: 1, tabs: [tab] }, report);
}

/** The sheet checked as any saved sheet is, and within the size a version may take. */
function finished(sheet: Sheet, report: ImportReport): ImportResult {
  if (new TextEncoder().encode(JSON.stringify(sheet)).length > BODY_MAX_BYTES) return { ok: false, problem: "too_large" };
  const checked = checkSheet(sheet);
  if (!checked.ok) return { ok: false, problem: "unreadable" };
  return { ok: true, sheet: checked.sheet, report };
}

/** An uploaded Excel file's bytes as a Rahat sheet. */
export async function sheetFromExcel(file: Uint8Array): Promise<ImportResult> {
  const workbook = await openWorkbook(file);
  if (!workbook) return { ok: false, problem: "unreadable" };
  return sheetFromWorkbook(workbook);
}

/** An uploaded CSV file's bytes as a Rahat sheet. */
export function sheetFromCsv(file: Uint8Array): ImportResult {
  const rows: string[][] = [];
  let moreRows = false;
  const read = eachCsvRow(file, (row) => {
    if (rows.length < MAX_ROWS) rows.push(row);
    else if (row.some((field) => field !== "")) moreRows = true;
  });
  if (!read) return { ok: false, problem: "unreadable" };
  return sheetFromCsvRows(rows, moreRows);
}
