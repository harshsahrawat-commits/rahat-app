/**
 * A sheet somebody uploads, as rows of words: an Excel file's first visible
 * sheet, or a CSV. For the pages that read a school's own sheet (Salaries'
 * "Upload sheet", docs/pay.md). The file is read and never stored; what its
 * rows mean is each page's own.
 */

import { createHash } from "node:crypto";
import type { Cell, Row } from "exceljs";
import { cellWords, eachCsvRow, openWorkbook } from "./sheet";

/** This many blank rows in a row end the sheet. */
const BLANK_RUN = 1000;

export type SheetProblem = "noFile" | "tooBig" | "notASheet" | "unreadable";
export type SheetFile =
  | {
      ok: true;
      rows: string[][];
      sheet: string;
      /** How many other visible sheets of the workbook hold something, and were not read. */
      otherSheets: number;
      /** Filled rows follow the last one read: the most a caller takes, or a long run of blank rows, ended it. */
      cut: boolean;
      name: string;
      sha256: string;
    }
  | { ok: false; problem: SheetProblem };

/** A cell's words; a whole number, typed or worked out by a formula, that Excel shows with leading zeros (the format 00000) keeps them. */
function shown(cell: Cell): string {
  const held = cell.value;
  const words = cellWords(held);
  // What a formula came to is read from the value: cell.formula works out a filled one again, and throws past the last column.
  const value = typeof held === "object" && held !== null && "result" in held ? held.result : held;
  const zeros = typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && /^0+$/.test(cell.numFmt ?? "");
  return zeros ? words.padStart(cell.numFmt.length, "0") : words;
}

/**
 * The rows of an uploaded file, blank rows kept so each keeps its number. It
 * stops after `rows` filled rows, so a caller asks for a few more than it
 * takes and can say the sheet is too long.
 */
export async function sheetFile(file: FormDataEntryValue | null, most: { bytes: number; rows: number; columns: number }): Promise<SheetFile> {
  if (!(file instanceof File) || file.size === 0) return { ok: false, problem: "noFile" };
  if (file.size > most.bytes) return { ok: false, problem: "tooBig" };
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".csv") && !lower.endsWith(".xlsx")) return { ok: false, problem: "notASheet" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const name = Array.from(file.name.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").trim()).slice(0, 200).join("").trim() || "sheet";
  const rows: string[][] = [];
  let filled = 0;
  let blanks = 0;
  let done = false;
  let cut = false;
  const keep = (cells: string[]) => {
    const blank = cells.every((c) => c.trim() === "");
    if (done) {
      cut ||= !blank;
      return false;
    }
    if (blank) {
      // Blank rows are kept only under a filled one, so each row keeps its
      // number; a long run of them (a sheet formatted far down) ends it.
      blanks += 1;
      done = blanks > BLANK_RUN;
      return !done;
    }
    filled += 1;
    done = filled > most.rows;
    cut = done;
    for (; blanks > 0; blanks--) rows.push([]);
    rows.push(cells);
    return !done;
  };
  if (lower.endsWith(".csv")) {
    const read = eachCsvRow(bytes, (row) => {
      keep(row.slice(0, most.columns));
    });
    return read ? { ok: true, rows, sheet: "CSV", otherSheets: 0, cut, name, sha256 } : { ok: false, problem: "unreadable" };
  }
  const workbook = await openWorkbook(bytes);
  const [sheet, ...others] = workbook?.worksheets.filter((ws) => ws.state === "visible") ?? [];
  if (!sheet) return { ok: false, problem: "unreadable" };
  const width = Math.min(sheet.columnCount, most.columns);
  const wordsOf = (row: Row) => {
    const cells: string[] = [];
    for (let c = 1; c <= width; c++) {
      const cell = row.getCell(c);
      // A merged cell's words belong to its first cell only, as readExcel() reads them.
      cells.push(cell.isMerged && cell.master.address !== cell.address ? "" : shown(cell));
    }
    return cells;
  };
  let last = 1;
  while (last <= sheet.rowCount && keep(wordsOf(sheet.getRow(last)))) last++;
  // Ended by a run of blank rows: only the rows that hold something are looked at after it.
  if (done && !cut) sheet.eachRow((row, r) => void (r > last && !cut && keep(wordsOf(row))));
  return { ok: true, rows, sheet: sheet.name, otherSheets: others.filter((ws) => ws.actualRowCount > 0).length, cut, name, sha256 };
}
