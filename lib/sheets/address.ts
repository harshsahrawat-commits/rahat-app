/**
 * Cell addresses in a Rahat sheet, written as Excel writes them ("B4",
 * "$C$2", "AZ1000"), so a formula typed in Rahat reads the same in the Excel
 * download and a formula pasted from Excel works in Rahat (the sheet plan,
 * /mnt/project-files/step-4/sheet-plan.md; docs/documents-plan.md, decision
 * 2: "the sheet: cells, formulas, sort, filter, and charts").
 *
 * Rows and columns are counted from 0 inside Rahat and from 1 (row) or "A"
 * (column) on screen. Pure: the sheet page in the browser and Rahat's server
 * use the same rules.
 */

/** The most a tab holds: 1,000 rows and 52 columns (A to AZ). */
export const MAX_ROWS = 1000;
export const MAX_COLS = 52;

/** A cell's place, counted from 0. */
export type CellPlace = { row: number; col: number };

/** "A" for 0, "Z" for 25, "AA" for 26, "AZ" for 51. */
export function columnName(col: number): string {
  let n = col + 1;
  let name = "";
  while (n > 0) {
    const rest = (n - 1) % 26;
    name = String.fromCharCode(65 + rest) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

/** 0 for "A", 51 for "AZ"; -1 for anything that is not one to three letters. */
export function columnIndex(name: string): number {
  if (!/^[A-Za-z]{1,3}$/.test(name)) return -1;
  let n = 0;
  for (const ch of name.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** "B4" for row 3, column 1. */
export function cellName(place: CellPlace): string {
  return `${columnName(place.col)}${place.row + 1}`;
}

/** The place of "B4" (no dollar signs), or null when it is not an address inside a tab's limits. */
export function parseCellName(name: string): CellPlace | null {
  const m = /^([A-Za-z]{1,3})([1-9][0-9]{0,6})$/.exec(name);
  if (!m) return null;
  const col = columnIndex(m[1]!);
  const row = Number(m[2]) - 1;
  if (col < 0 || col >= MAX_COLS || row >= MAX_ROWS) return null;
  return { row, col };
}

/** A rectangle of cells, its corners included, top-left first. */
export type CellArea = { top: number; left: number; bottom: number; right: number };

/** "B2:D9", or "B2" for one cell. */
export function areaName(area: CellArea): string {
  const a = cellName({ row: area.top, col: area.left });
  const b = cellName({ row: area.bottom, col: area.right });
  return a === b ? a : `${a}:${b}`;
}

/** The area "B2:D9" or "B2" names, corners in either order, or null. */
export function parseAreaName(name: string): CellArea | null {
  const [first, second, more] = name.split(":");
  if (more !== undefined || !first) return null;
  const a = parseCellName(first);
  const b = second === undefined ? a : parseCellName(second);
  if (!a || !b) return null;
  return {
    top: Math.min(a.row, b.row),
    left: Math.min(a.col, b.col),
    bottom: Math.max(a.row, b.row),
    right: Math.max(a.col, b.col),
  };
}
