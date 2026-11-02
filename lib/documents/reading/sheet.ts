/**
 * An uploaded Excel (.xlsx) or CSV file read as a table (the documents' core,
 * pull request 6; docs/documents-plan.md, "Reading files"): each visible
 * sheet's first rows, as the words of each cell, for the Workspace to show.
 * Numbers lose the floating-point noise a spreadsheet hides, dates read day
 * first as Indian schools write them, a formula shows its last result, and a
 * merged cell shows its words once. The whole file is always one click away
 * ("Open the file"), so a large sheet shows its first rows and says so.
 *
 * Excel files go through exceljs, which Rahat already uses for the marks
 * export, after the zip is unpacked within limits (lib/documents/reading/zip.ts);
 * CSV is read here. Server only.
 */

import type { CellValue, Workbook } from "exceljs";
import { CELL_CHARS, COLUMNS_SHOWN, ROWS_SHOWN, SHEETS_SHOWN, type PreviewProblem, type SheetView } from "./kinds";
import { zipWithinLimits } from "./zip";

export type SheetReading = { ok: true; sheets: SheetView[]; moreSheets: number } | { ok: false; problem: PreviewProblem };

const two = (n: number) => String(n).padStart(2, "0");

/** A cell's words as a spreadsheet shows them, near enough. */
export function cellWords(value: CellValue | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return Number.isFinite(value) ? String(Number(value.toPrecision(12))) : "";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    // Excel's dates carry no time zone; exceljs reads them as UTC.
    const day = `${two(value.getUTCDate())}/${two(value.getUTCMonth() + 1)}/${value.getUTCFullYear()}`;
    const time = value.getUTCHours() || value.getUTCMinutes() ? ` ${two(value.getUTCHours())}:${two(value.getUTCMinutes())}` : "";
    return day + time;
  }
  if (typeof value === "object") {
    if ("error" in value) return String(value.error);
    if ("richText" in value && Array.isArray(value.richText)) return value.richText.map((r) => r.text).join("");
    if ("hyperlink" in value) return typeof value.text === "string" ? value.text : cellWords(value.text as CellValue);
    if ("result" in value) return cellWords(value.result as CellValue);
  }
  return "";
}

const cut = (s: string) => (s.length > CELL_CHARS ? `${s.slice(0, CELL_CHARS - 1)}…` : s);

/** Rows without the empty ones at the end, and without the empty columns on the right. */
function trimmed(rows: string[][]): string[][] {
  let last = rows.length;
  while (last > 0 && rows[last - 1]!.every((c) => c === "")) last -= 1;
  const kept = rows.slice(0, last);
  const width = kept.reduce((w, r) => {
    let n = r.length;
    while (n > 0 && r[n - 1] === "") n -= 1;
    return Math.max(w, n);
  }, 0);
  return kept.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
}

export async function readExcel(file: Uint8Array): Promise<SheetReading> {
  const zip = zipWithinLimits(file);
  if (!zip) return { ok: false, problem: "unreadable" };
  const ExcelJS = (await import("exceljs")).default;
  const workbook: Workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength) as unknown as ArrayBuffer);
  } catch {
    return { ok: false, problem: "unreadable" };
  }
  const visible = workbook.worksheets.filter((ws) => ws.state === "visible");
  const sheets = visible.slice(0, SHEETS_SHOWN).map((ws): SheetView => {
    const rows: string[][] = [];
    const height = Math.min(ws.rowCount, ROWS_SHOWN);
    const width = Math.min(ws.columnCount, COLUMNS_SHOWN);
    for (let r = 1; r <= height; r++) {
      const row = ws.getRow(r);
      const words: string[] = [];
      for (let c = 1; c <= width; c++) {
        const cell = row.getCell(c);
        // A merged cell's words belong to its first cell only.
        words.push(cell.isMerged && cell.master.address !== cell.address ? "" : cut(cellWords(cell.value)));
      }
      rows.push(words);
    }
    return { name: ws.name, rows: trimmed(rows), totalRows: ws.actualRowCount, totalColumns: ws.actualColumnCount };
  });
  return { ok: true, sheets, moreSheets: Math.max(0, visible.length - SHEETS_SHOWN) };
}

/**
 * A CSV file's rows (RFC 4180: commas, double quotes around a field that
 * holds a comma, a quote or a line break, a quote inside doubled). A
 * semicolon-separated file, as Excel writes in some countries, is read too.
 */
export function readCsv(file: Uint8Array): SheetReading {
  let text = new TextDecoder("utf-8").decode(file);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (text.includes("\u0000")) return { ok: false, problem: "unreadable" };
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const separator = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";

  const rows: string[][] = [];
  let totalRows = 0;
  let widest = 0;
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    totalRows += 1;
    widest = Math.max(widest, row.length);
    if (rows.length < ROWS_SHOWN) rows.push(row.slice(0, COLUMNS_SHOWN).map(cut));
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === separator) endField();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      endRow();
    } else field += ch;
  }
  if (field !== "" || row.length > 0) endRow();
  return { ok: true, sheets: [{ name: "Sheet 1", rows: trimmed(rows), totalRows, totalColumns: widest }], moreSheets: 0 };
}
