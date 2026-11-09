/**
 * One tab of a Rahat sheet as a CSV file (the sheet plan, pull request 5):
 * each cell as it shows on the screen, as Excel and Google Sheets write a
 * CSV, so a mark formatted with one decimal comes out "82.0" and a date
 * "15/11/2026". Formulas come out as their results; a CSV has no formulas,
 * looks, widths or charts, which the Excel download keeps (./excel.ts).
 *
 * The file is RFC 4180 with CRLF line ends, starting with the UTF-8 mark so
 * Excel on Windows reads Hindi names rightly (lib/csv.ts, issue #90). Words
 * that start as a formula would ("=", "+", "-", "@") get an apostrophe in
 * front, so a spreadsheet opening the file never runs them; numbers, negative
 * ones included, are left as they are. Pure.
 */

import { cellName, parseCellName } from "./address";
import { calculate } from "./calc";
import { formatValue } from "./format";
import { holdsContent, type Sheet } from "./model";

const BOM = "﻿";

/** A field as RFC 4180 writes it, after the formula guard for words. */
function field(text: string, words: boolean): string {
  const safe = words && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The tab's cells, from A1 to the last row and column holding something, as CSV text. */
export function tabCsv(sheet: Sheet, tabId: string): string {
  const tab = sheet.tabs.find((t) => t.id === tabId);
  if (!tab) return BOM;
  const shown = calculate(sheet).get(tab.id);
  let lastRow = -1;
  let lastCol = -1;
  for (const [address, cell] of Object.entries(tab.cells)) {
    const place = parseCellName(address);
    if (!holdsContent(cell) || !place) continue;
    lastRow = Math.max(lastRow, place.row);
    lastCol = Math.max(lastCol, place.col);
  }
  const lines: string[] = [];
  for (let r = 0; r <= lastRow; r += 1) {
    const fields: string[] = [];
    for (let c = 0; c <= lastCol; c += 1) {
      const address = cellName({ row: r, col: c });
      const cell = tab.cells[address];
      if (!holdsContent(cell)) {
        fields.push("");
        continue;
      }
      const value = shown?.get(address) ?? null;
      fields.push(field(formatValue(value, cell!.s?.nf), typeof value === "string"));
    }
    lines.push(fields.join(","));
  }
  return BOM + lines.map((l) => `${l}\r\n`).join("");
}
