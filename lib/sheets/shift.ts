/**
 * Changes to a Rahat sheet that move cells, with every formula following
 * them as it does in Excel (the sheet plan,
 * /mnt/project-files/step-4/sheet-plan.md):
 *
 * - copying a formula to another cell moves its references by the same
 *   number of rows and columns, except the parts fixed with a dollar sign
 *   (translateFormula: pasting, filling down);
 * - adding or removing rows or columns moves every reference to the cells
 *   that moved, a range grows or shrinks, and a reference to a removed cell
 *   becomes #REF! (insertLines, removeLines); a chart's cells move the same
 *   way, and a chart whose cells are all removed goes with them;
 * - sorting moves whole rows, each formula moving with its row as if copied
 *   (sortRows), while formulas elsewhere keep pointing where they pointed;
 * - renaming a tab rewrites the formulas that name it, and removing one turns
 *   those references into #REF! (renameTab, removeTab).
 *
 * Every change returns a new sheet and leaves the one given untouched, so the
 * page can keep the old one for Undo. Pure.
 */

import { cellName, columnName, MAX_COLS, MAX_ROWS, parseCellName, type CellArea } from "./address";
import type { SheetValues } from "./calc";
import { shiftCharts } from "./chart";
import { mapRefs, parseFormula, writeFormula, type Node, type RefCorner } from "./formula";
import type { Cell, Sheet, Tab } from "./model";
import { compareValues, isError, type Value } from "./values";

type RefNode = Extract<Node, { type: "ref" | "range" }>;
const REF_ERROR: Node = { type: "error", value: "#REF!" };

/** Rewrites each reference of a formula; a formula Rahat cannot read is left as it is. */
function rewrite(formula: string, swap: (ref: RefNode) => Node): string {
  const parsed = parseFormula(formula);
  if (!parsed.ok) return formula;
  return writeFormula(mapRefs(parsed.node, swap));
}

/** A formula copied `rows` down and `cols` across: its unfixed parts move with it. */
export function translateFormula(formula: string, rows: number, cols: number): string {
  if (rows === 0 && cols === 0) return formula;
  const move = (c: RefCorner): RefCorner | null => {
    const row = c.rowFixed ? c.row : c.row + rows;
    const col = c.colFixed ? c.col : c.col + cols;
    return row < 0 || row >= MAX_ROWS || col < 0 || col >= MAX_COLS ? null : { ...c, row, col };
  };
  return rewrite(formula, (ref) => {
    if (ref.type === "ref") {
      const at = move(ref.at);
      return at ? { ...ref, at } : REF_ERROR;
    }
    const from = move(ref.from);
    const to = move(ref.to);
    return from && to ? { ...ref, from, to } : REF_ERROR;
  });
}

/** Whether a reference points at a given tab, from a formula on tab `ownName`. */
function pointsAt(ref: RefNode, ownName: string, tabName: string): boolean {
  return (ref.tab ?? ownName).toLowerCase() === tabName.toLowerCase();
}

export type Axis = "rows" | "cols";

/**
 * Which lines the rows and columns menu offers for the cells selected (#688):
 * whole rows (every column selected) offer only the row actions and whole
 * columns only the column actions, as in Excel and Google Sheets; any other
 * selection, the whole tab included, offers both.
 */
export function linesOffered(tab: Pick<Tab, "rows" | "cols">, area: CellArea): Axis[] {
  const wholeRows = area.left === 0 && area.right >= tab.cols - 1;
  const wholeCols = area.top === 0 && area.bottom >= tab.rows - 1;
  if (wholeRows && !wholeCols) return ["rows"];
  if (wholeCols && !wholeRows) return ["cols"];
  return ["rows", "cols"];
}

const along = (axis: Axis) => (axis === "rows" ? "row" : "col");

/** Copies a sheet's formulas through `change`, each told the name of the tab it sits on. */
function everyFormula(tabs: Tab[], change: (formula: string, ownName: string) => string): Tab[] {
  return tabs.map((tab) => {
    let changed = false;
    const cells: Record<string, Cell> = {};
    for (const [address, cell] of Object.entries(tab.cells)) {
      if (cell.f === undefined) {
        cells[address] = cell;
        continue;
      }
      const f = change(cell.f, tab.name);
      if (f !== cell.f) changed = true;
      cells[address] = f === cell.f ? cell : { ...cell, f };
    }
    return changed ? { ...tab, cells } : tab;
  });
}

/** Moves a tab's cells: each one's new address, or null to drop it. */
function moveCells(tab: Tab, place: (row: number, col: number) => { row: number; col: number } | null): Record<string, Cell> {
  const cells: Record<string, Cell> = {};
  for (const [address, cell] of Object.entries(tab.cells)) {
    const p = parseCellName(address);
    if (!p) continue;
    const to = place(p.row, p.col);
    if (to) cells[cellName(to)] = cell;
  }
  return cells;
}

function movedWidths(tab: Tab, place: (col: number) => number | null): Tab["widths"] {
  if (!tab.widths) return undefined;
  const widths: Record<string, number> = {};
  for (const [letter, w] of Object.entries(tab.widths)) {
    const p = parseCellName(`${letter}1`);
    if (!p) continue;
    const to = place(p.col);
    if (to !== null) widths[columnName(to)] = w;
  }
  return widths;
}

/** A tab with its charts moved with its rows or columns; a tab left with none drops the key, as the saved shape asks. */
function withCharts(tab: Tab, charts: Tab["charts"]): Tab {
  if (charts?.length) return { ...tab, charts };
  const { charts: _gone, ...rest } = tab;
  void _gone;
  return rest;
}

export type ShiftResult = { ok: true; sheet: Sheet } | { ok: false; problem: "full" | "last" | "no_tab" };

/**
 * Adds `count` empty rows (or columns) to a tab before row (or column) `at`,
 * counted from 0. Refused when the tab would pass 1,000 rows or 52 columns.
 */
export function insertLines(sheet: Sheet, tabId: string, axis: Axis, at: number, count: number): ShiftResult {
  const target = sheet.tabs.find((t) => t.id === tabId);
  if (!target) return { ok: false, problem: "no_tab" };
  const size = axis === "rows" ? target.rows : target.cols;
  if (size + count > (axis === "rows" ? MAX_ROWS : MAX_COLS)) return { ok: false, problem: "full" };
  const k = along(axis);
  const shift = (c: RefCorner): RefCorner => (c[k] >= at ? { ...c, [k]: c[k] + count } : c);
  const tabs = everyFormula(sheet.tabs, (f, own) =>
    rewrite(f, (ref) => {
      if (!pointsAt(ref, own, target.name)) return ref;
      if (ref.type === "ref") return { ...ref, at: shift(ref.at) };
      return { ...ref, from: shift(ref.from), to: shift(ref.to) };
    }),
  ).map((tab) => {
    if (tab.id !== tabId) return tab;
    const cells = moveCells(tab, (row, col) =>
      axis === "rows" ? { row: row >= at ? row + count : row, col } : { row, col: col >= at ? col + count : col },
    );
    const next: Tab = { ...tab, cells, [axis]: size + count };
    if (axis === "cols") next.widths = movedWidths(tab, (col) => (col >= at ? col + count : col));
    return withCharts(next, shiftCharts(tab.charts, axis, at, count, size + count));
  });
  return { ok: true, sheet: { ...sheet, tabs } };
}

/**
 * Removes `count` rows (or columns) of a tab from row (or column) `at`.
 * Formulas pointing at a removed cell show #REF!; a range losing some of its
 * rows shrinks, one losing all of them shows #REF!. A tab keeps at least one
 * row and one column.
 */
export function removeLines(sheet: Sheet, tabId: string, axis: Axis, at: number, count: number): ShiftResult {
  const target = sheet.tabs.find((t) => t.id === tabId);
  if (!target) return { ok: false, problem: "no_tab" };
  const size = axis === "rows" ? target.rows : target.cols;
  const end = Math.min(at + count, size);
  const gone = end - at;
  if (gone <= 0) return { ok: true, sheet };
  if (gone >= size) return { ok: false, problem: "last" };
  const k = along(axis);
  const tabs = everyFormula(sheet.tabs, (f, own) =>
    rewrite(f, (ref) => {
      if (!pointsAt(ref, own, target.name)) return ref;
      if (ref.type === "ref") {
        const v = ref.at[k];
        if (v >= at && v < end) return REF_ERROR;
        return v >= end ? { ...ref, at: { ...ref.at, [k]: v - gone } } : ref;
      }
      const a = ref.from[k];
      const b = ref.to[k];
      if (a >= at && b < end) return REF_ERROR;
      const na = a >= end ? a - gone : a >= at ? at : a;
      const nb = b >= end ? b - gone : b >= at ? at - 1 : b;
      return { ...ref, from: { ...ref.from, [k]: na }, to: { ...ref.to, [k]: nb } };
    }),
  ).map((tab) => {
    if (tab.id !== tabId) return tab;
    const keep = (v: number) => (v < at ? v : v >= end ? v - gone : null);
    const cells = moveCells(tab, (row, col) => {
      const v = keep(axis === "rows" ? row : col);
      if (v === null) return null;
      return axis === "rows" ? { row: v, col } : { row, col: v };
    });
    const next: Tab = { ...tab, cells, [axis]: size - gone };
    if (axis === "cols") next.widths = movedWidths(tab, keep);
    return withCharts(next, shiftCharts(tab.charts, axis, at, -gone, size - gone));
  });
  return { ok: true, sheet: { ...sheet, tabs } };
}

export type SortSpec = {
  tabId: string;
  /** The rows sorted, counted from 0, both included: a header row above them stays put. */
  fromRow: number;
  toRow: number;
  /** The column whose values decide the order. */
  byCol: number;
  descending: boolean;
};

/**
 * Sorts whole rows of a tab by one column's worked-out values, as Excel
 * does: numbers, then words (capitals ignored), then TRUE and FALSE, with
 * empty cells always last and errors just before them; rows with equal
 * values keep their order. Each formula in a moved row moves with it as if
 * copied there.
 */
export function sortRows(sheet: Sheet, values: SheetValues, spec: SortSpec): Sheet {
  const tab = sheet.tabs.find((t) => t.id === spec.tabId);
  if (!tab || spec.toRow <= spec.fromRow) return sheet;
  const vals = values.get(tab.id);
  const rows: { row: number; v: Value }[] = [];
  for (let r = spec.fromRow; r <= spec.toRow; r += 1) {
    rows.push({ row: r, v: vals?.get(cellName({ row: r, col: spec.byCol })) ?? null });
  }
  const bucket = (v: Value) => (v === null || v === "" ? 2 : isError(v) ? 1 : 0);
  rows.sort((a, b) => {
    const ba = bucket(a.v);
    const bb = bucket(b.v);
    if (ba !== bb || ba !== 0) return ba - bb;
    const c = compareValues(a.v as Exclude<Value, { error: string }>, b.v as Exclude<Value, { error: string }>);
    return spec.descending ? -c : c;
  });
  const newRowOf = new Map<number, number>();
  rows.forEach((r, i) => newRowOf.set(r.row, spec.fromRow + i));
  const cells: Record<string, Cell> = {};
  for (const [address, cell] of Object.entries(tab.cells)) {
    const p = parseCellName(address);
    if (!p) continue;
    const to = newRowOf.get(p.row) ?? p.row;
    const moved = cell.f !== undefined && to !== p.row ? { ...cell, f: translateFormula(cell.f, to - p.row, 0) } : cell;
    cells[cellName({ row: to, col: p.col })] = moved;
  }
  return { ...sheet, tabs: sheet.tabs.map((t) => (t.id === tab.id ? { ...t, cells } : t)) };
}

/** Renames a tab, rewriting every formula that names it. The name is checked by the caller (tabNameProblem). */
export function renameTab(sheet: Sheet, tabId: string, name: string): Sheet {
  const target = sheet.tabs.find((t) => t.id === tabId);
  if (!target) return sheet;
  const old = target.name;
  const tabs = everyFormula(sheet.tabs, (f, own) =>
    rewrite(f, (ref) => (ref.tab !== undefined && pointsAt(ref, own, old) ? { ...ref, tab: name } : ref)),
  ).map((t) => (t.id === tabId ? { ...t, name } : t));
  return { ...sheet, tabs };
}

/** Removes a tab; formulas on other tabs that named it show #REF!. The last tab cannot go. */
export function removeTab(sheet: Sheet, tabId: string): ShiftResult {
  const target = sheet.tabs.find((t) => t.id === tabId);
  if (!target) return { ok: false, problem: "no_tab" };
  if (sheet.tabs.length === 1) return { ok: false, problem: "last" };
  const rest = sheet.tabs.filter((t) => t.id !== tabId);
  const tabs = everyFormula(rest, (f, own) => rewrite(f, (ref) => (ref.tab !== undefined && pointsAt(ref, own, target.name) ? REF_ERROR : ref)));
  return { ok: true, sheet: { ...sheet, tabs } };
}

