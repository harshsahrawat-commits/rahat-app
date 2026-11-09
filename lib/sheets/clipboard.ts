/**
 * Copy and paste between a Rahat sheet and Excel, Google Sheets or any page
 * (the sheet plan, /mnt/project-files/step-4/sheet-plan.md): what crosses is
 * tab-separated text, rows on lines, as Excel and Google Sheets put it on the
 * clipboard, with a value that holds a tab, a line break or a quote marked
 * off in double quotes. Copying gives each cell as it shows (a date as
 * 15/11/2026, a per cent as 85%); pasting reads each piece as if typed
 * (./input.ts), so "82" lands as a number and 15/11/2026 as a date. Within
 * Rahat, the page keeps the copied cells too, so formulas paste as formulas
 * (./edit.ts). Pure.
 */

import { cellName, type CellArea } from "./address";
import type { SheetValues } from "./calc";
import type { Block } from "./edit";
import { formatValue } from "./format";
import { entryFromInput } from "./input";
import type { Cell, Tab } from "./model";

/** Rows of values as tab-separated text, quoted where a value needs it. */
export function writeTsv(rows: string[][]): string {
  const field = (v: string) => (/[\t\r\n"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(field).join("\t")).join("\n");
}

/**
 * Tab-separated text as rows of values. A value starting with a double
 * quote runs to its closing quote, line breaks and tabs inside it kept, and
 * "" inside it is one quote; a stray quote elsewhere is kept as it is. The
 * line break at the very end, which Excel adds, makes no empty row.
 */
export function readTsv(text: string): string[][] {
  const s = text.replace(/\r\n?/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let i = 0;
  const n = s.length;
  if (n === 0) return [];
  for (;;) {
    let value = "";
    if (s[i] === '"') {
      // A quoted value: find where it closes.
      let j = i + 1;
      let closed = false;
      let inner = "";
      while (j < n) {
        if (s[j] === '"') {
          if (s[j + 1] === '"') {
            inner += '"';
            j += 2;
            continue;
          }
          closed = true;
          j += 1;
          break;
        }
        inner += s[j];
        j += 1;
      }
      if (closed && (j === n || s[j] === "\t" || s[j] === "\n")) {
        value = inner;
        i = j;
      } else {
        // Not a quoted value after all: read it plainly.
        const end = nextBreak(s, i);
        value = s.slice(i, end);
        i = end;
      }
    } else {
      const end = nextBreak(s, i);
      value = s.slice(i, end);
      i = end;
    }
    row.push(value);
    if (i >= n) {
      rows.push(row);
      break;
    }
    if (s[i] === "\t") {
      i += 1;
      continue;
    }
    // A line break: the row ends; one at the very end ends the text.
    rows.push(row);
    row = [];
    i += 1;
    if (i >= n) break;
  }
  return rows;
}

function nextBreak(s: string, from: number): number {
  for (let k = from; k < s.length; k += 1) if (s[k] === "\t" || s[k] === "\n") return k;
  return s.length;
}

/** The cells of an area as text, each as it shows on the sheet, leaving out the rows in `skip` (those a filter hides, as Excel copies). */
export function areaText(tab: Tab, values: SheetValues, area: CellArea, skip?: ReadonlySet<number>): string {
  const shown = values.get(tab.id);
  const rows: string[][] = [];
  for (let r = area.top; r <= area.bottom; r += 1) {
    if (skip?.has(r)) continue;
    const row: string[] = [];
    for (let c = area.left; c <= area.right; c += 1) {
      const address = cellName({ row: r, col: c });
      const cell = tab.cells[address];
      row.push(cell ? formatValue(shown?.get(address) ?? null, cell.s?.nf) : "");
    }
    rows.push(row);
  }
  return writeTsv(rows);
}

/** Pasted text as a block of cells, each piece read as if typed. */
export function blockFromText(text: string): Block {
  const cellOf = (piece: string): Cell | null => {
    const entry = entryFromInput(piece);
    return entry.cell && entry.nf ? { ...entry.cell, s: { nf: entry.nf } } : entry.cell;
  };
  return { cells: readTsv(text).map((row) => row.map(cellOf)) };
}
