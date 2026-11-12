/**
 * A table on a slide, changed (the slides plan, section 9 of
 * docs/documents-plan.md, pull request 3): a cell's words, a row or a column
 * added or deleted, the heading row on or off, as PowerPoint's and Google
 * Slides' table tools do. Each change is a new table, so the slide editor
 * keeps the old one for Undo; a change the limits refuse (./model.ts: 20 rows,
 * 10 columns, 500 characters a cell, never the last row or column) gives back
 * the same table, so the editor records nothing. Pure.
 */

import { MAX_TABLE_CELL_CHARS, MAX_TABLE_COLS, MAX_TABLE_ROWS, type TableBox } from "./model";

/** A table's rows and columns. */
export const tableShape = (box: TableBox) => ({ rows: box.cells.length, cols: box.cells[0]?.length ?? 0 });

/** One cell's words, cut at the limit; line breaks are kept. */
export function setCell(box: TableBox, r: number, c: number, words: string): TableBox {
  const row = box.cells[r];
  if (!row || c < 0 || c >= row.length) return box;
  const text = words.replace(/\r\n?/g, "\n").slice(0, MAX_TABLE_CELL_CHARS);
  if (row[c] === text) return box;
  return { ...box, cells: box.cells.map((cells, i) => (i === r ? cells.map((t, j) => (j === c ? text : t)) : cells)) };
}

/** An empty row put in at a place: 0 above the first row, the number of rows below the last. */
export function addRow(box: TableBox, at: number): TableBox {
  const { rows, cols } = tableShape(box);
  if (rows >= MAX_TABLE_ROWS || at < 0 || at > rows) return box;
  const cells = [...box.cells];
  cells.splice(at, 0, Array.from({ length: cols }, () => ""));
  return { ...box, cells };
}

/** An empty column put in at a place: 0 left of the first column, the number of columns right of the last. */
export function addColumn(box: TableBox, at: number): TableBox {
  const { cols } = tableShape(box);
  if (cols >= MAX_TABLE_COLS || at < 0 || at > cols) return box;
  return { ...box, cells: box.cells.map((row) => [...row.slice(0, at), "", ...row.slice(at)]) };
}

/** A row taken out, never the last one. */
export function deleteRow(box: TableBox, r: number): TableBox {
  const { rows } = tableShape(box);
  if (rows <= 1 || r < 0 || r >= rows) return box;
  return { ...box, cells: box.cells.filter((_, i) => i !== r) };
}

/** A column taken out, never the last one. */
export function deleteColumn(box: TableBox, c: number): TableBox {
  const { cols } = tableShape(box);
  if (cols <= 1 || c < 0 || c >= cols) return box;
  return { ...box, cells: box.cells.map((row) => row.filter((_, j) => j !== c)) };
}

/** The first row as the table's headings, or as an ordinary row. */
export function setHeader(box: TableBox, header: boolean): TableBox {
  return box.header === header ? box : { ...box, header };
}

/**
 * The cell Tab moves to from a cell: the next one along the row, then the
 * first of the next row (Shift+Tab goes back the same way). Null past the
 * last cell, where Tab adds a row as in PowerPoint, or before the first.
 */
export function nextCell(box: TableBox, at: { r: number; c: number }, back: boolean): { r: number; c: number } | null {
  const { rows, cols } = tableShape(box);
  const n = at.r * cols + at.c + (back ? -1 : 1);
  if (n < 0 || n >= rows * cols) return null;
  return { r: Math.floor(n / cols), c: n % cols };
}
