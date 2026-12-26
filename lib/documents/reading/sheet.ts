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
  // A whole number is written out in full (a 13-digit ISBN); only a fraction carries noise to round off.
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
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

/**
 * An uploaded Excel file opened by exceljs, after its zip is unpacked within
 * limits; null when it cannot be read. Making a Rahat sheet from the file
 * (lib/sheets/import.ts) opens it the same way.
 */
export async function openWorkbook(file: Uint8Array): Promise<Workbook | null> {
  const zip = zipWithinLimits(file);
  if (!zip) return null;
  const ExcelJS = (await import("exceljs")).default;
  const workbook: Workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength) as unknown as ArrayBuffer);
  } catch {
    return null;
  }
  return workbook;
}

export async function readExcel(file: Uint8Array): Promise<SheetReading> {
  const workbook = await openWorkbook(file);
  if (!workbook) return { ok: false, problem: "unreadable" };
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

/** How many letters a file holds that an earlier program had already lost: a \ufffd written out in UTF-8. */
function savedAsLost(file: Uint8Array): number {
  let count = 0;
  for (let i = file.indexOf(0xef); i !== -1; i = file.indexOf(0xef, i + 1)) if (file[i + 1] === 0xbf && file[i + 2] === 0xbd) count += 1;
  return count;
}

/**
 * Each row of a CSV file in turn, as the words of its fields (RFC 4180:
 * commas, double quotes around a field that holds a comma, a quote or a line
 * break, a quote inside doubled). A semicolon-separated file, as Excel writes
 * in some countries, is read too, and so is a file in the Windows character
 * set rather than UTF-8. False when the file is not text. Making a
 * Rahat sheet from the file (lib/sheets/import.ts) reads it the same way.
 */
export function eachCsvRow(file: Uint8Array, onRow: (fields: string[]) => void): boolean {
  let text = new TextDecoder("utf-8").decode(file);
  // Excel's plain "CSV (Comma delimited)" on Windows is not UTF-8 but the Windows character set, where
  // hardly any accented letter reads as UTF-8. A UTF-8 file with a few damaged letters loses only those:
  // one that starts with the UTF-8 mark is UTF-8, and a \ufffd saved in the file was lost before it came here.
  const marked = file[0] === 0xef && file[1] === 0xbb && file[2] === 0xbf;
  const kept = text.match(/[^\u0000-\u007f\ufeff\ufffd]/g)?.length ?? 0;
  const damaged = (text.match(/\ufffd/g)?.length ?? 0) - savedAsLost(file);
  if (!marked && damaged > 0 && damaged >= kept) text = new TextDecoder("windows-1252").decode(file);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (text.includes("\u0000")) return false;
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const separator = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";

  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    onRow(row);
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
  return true;
}

/** A CSV file's first rows, for the Workspace to show. */
export function readCsv(file: Uint8Array): SheetReading {
  const rows: string[][] = [];
  let totalRows = 0;
  let widest = 0;
  const read = eachCsvRow(file, (row) => {
    totalRows += 1;
    widest = Math.max(widest, row.length);
    if (rows.length < ROWS_SHOWN) rows.push(row.slice(0, COLUMNS_SHOWN).map(cut));
  });
  if (!read) return { ok: false, problem: "unreadable" };
  return { ok: true, sheets: [{ name: "Sheet 1", rows: trimmed(rows), totalRows, totalColumns: widest }], moreSheets: 0 };
}
