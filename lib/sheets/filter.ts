/**
 * The filter on a Rahat sheet (the sheet plan, section 8 of
 * docs/documents-plan.md, the pull request after formatting and sort): rows
 * hidden on the person's own screen only, as a filter view is in Google
 * Sheets, and never saved, so a colleague opening the sheet sees every row.
 *
 * Row 1 is the heading row and is never hidden. For each column filtered, the
 * person ticks the values to show, as the cells show them ("82.0", "15/11/2026",
 * a blank); a row whose cell in any filtered column shows something else is
 * hidden. Which rows are hidden is worked out when the filter changes, and
 * again after a change that reorders rows or brings back another sheet
 * (sorting, Undo and Redo, a colleague's or an older version), but not while
 * the person types: a mark changed to one the filter would hide stays in view
 * until then, as in Excel. Rows added or deleted move the hidden rows with
 * them, so a row just added shows.
 *
 * Also here: where each row sits once some are hidden, moving with the
 * keyboard over the rows in view only, and the runs of rows in view inside an
 * area, which the grid clears, styles and deletes so that a hidden row is
 * never touched. Pure.
 */

import { cellName, type CellArea, type CellPlace } from "./address";
import type { SheetValues } from "./calc";
import { formatValue } from "./format";
import type { Tab } from "./model";
import { lastUsed, moveFrom, type Direction } from "./navigate";
import type { Value } from "./values";

/** The values to show in each filtered column, by column number, as the cells show them ("" is a blank). */
export type Filter = Record<number, string[]>;

/** How a cell shows on the sheet, the text the filter compares; "" for an empty cell. */
export function shownText(tab: Tab, values: SheetValues, row: number, col: number): string {
  const address = cellName({ row, col });
  const cell = tab.cells[address];
  if (!cell) return "";
  return formatValue(values.get(tab.id)?.get(address) ?? null, cell.s?.nf);
}

/** One value a column shows below row 1, and how many rows show it. */
export type FilterChoice = { text: string; count: number };

/**
 * The values a column shows in the rows below row 1 that are in use, each once
 * with how many rows show it: numbers smallest first, then words A to Z, then
 * the blank, as Google Sheets lists them.
 */
export function filterChoices(tab: Tab, values: SheetValues, col: number): FilterChoice[] {
  const last = lastUsed(tab).row;
  const seen = new Map<string, { count: number; value: Value }>();
  for (let r = 1; r <= last; r += 1) {
    const text = shownText(tab, values, r, col);
    const was = seen.get(text);
    if (was) was.count += 1;
    else seen.set(text, { count: 1, value: values.get(tab.id)?.get(cellName({ row: r, col })) ?? null });
  }
  const rank = (text: string, value: Value) => (text === "" ? 2 : typeof value === "number" ? 0 : 1);
  return [...seen.entries()]
    .sort(([a, x], [b, y]) => {
      const byKind = rank(a, x.value) - rank(b, y.value);
      if (byKind !== 0) return byKind;
      if (typeof x.value === "number" && typeof y.value === "number" && x.value !== y.value) return x.value - y.value;
      // Words A to Z whatever their case; "4-A" before "4-a" when they differ only by it, so the list keeps one order.
      return a.localeCompare(b, "en-IN", { numeric: true, sensitivity: "base" }) || (a < b ? -1 : a > b ? 1 : 0);
    })
    .map(([text, { count }]) => ({ text, count }));
}

/** The rows the filter hides: rows below row 1, up to the last in use, showing a value not ticked in a filtered column. */
export function hiddenRows(tab: Tab, values: SheetValues, filter: Filter): Set<number> {
  const hidden = new Set<number>();
  const columns = Object.entries(filter)
    .map(([col, allowed]) => ({ col: Number(col), allowed: new Set(allowed) }))
    .filter(({ col }) => Number.isInteger(col) && col >= 0 && col < tab.cols);
  if (columns.length === 0) return hidden;
  const last = lastUsed(tab).row;
  for (let r = 1; r <= last; r += 1) {
    if (columns.some(({ col, allowed }) => !allowed.has(shownText(tab, values, r, col)))) hidden.add(r);
  }
  return hidden;
}

/** A filter with a column's values to show changed: null shows every value, which takes the column out of it. */
export function setColumnFilter(filter: Filter, col: number, allowed: string[] | null): Filter {
  const next: Filter = { ...filter };
  if (allowed === null) delete next[col];
  else next[col] = [...new Set(allowed)];
  return next;
}

/** The filter after columns are added at `at` (count above 0) or deleted from `at` (count below 0), so it stays on the same columns. */
export function shiftFilter(filter: Filter, at: number, count: number): Filter {
  const next: Filter = {};
  for (const [key, allowed] of Object.entries(filter)) {
    const col = Number(key);
    if (col < at) next[col] = allowed;
    else if (count > 0) next[col + count] = allowed;
    else if (col >= at - count) next[col + count] = allowed;
    // A filtered column deleted takes its condition with it.
  }
  return next;
}

/** The conditions on `count` columns from `at`, which deleting those columns takes away: kept so Undo can put them back. */
export function conditionsOn(filter: Filter, at: number, count: number): Filter {
  const taken: Filter = {};
  for (const [key, allowed] of Object.entries(filter)) {
    const col = Number(key);
    if (col >= at && col < at + count) taken[col] = allowed;
  }
  return taken;
}

/**
 * The filter after Undo of a step that added columns at `at` (count above 0) or
 * deleted them from `at` (count below 0, `taken` holding the conditions those
 * columns had), so it is back on the same columns as before the step.
 */
export function unshiftFilter(filter: Filter, at: number, count: number, taken: Filter): Filter {
  const back = shiftFilter(filter, at, -count);
  return count < 0 ? { ...back, ...taken } : back;
}

/**
 * The hidden rows after rows are added at `at` (count above 0) or deleted from
 * `at` (count below 0): the rows added show, the rows deleted go. Row 1 always
 * shows, so a hidden row that becomes row 1, when row 1 is deleted, shows too.
 */
export function shiftHidden(hidden: ReadonlySet<number>, at: number, count: number): Set<number> {
  const next = new Set<number>();
  for (const r of hidden) {
    if (r < at) next.add(r);
    else if (count > 0) next.add(r + count);
    else if (r >= at - count && r + count > 0) next.add(r + count);
  }
  return next;
}

/**
 * Where the rows sit once some are hidden: `shown` lists the rows in view in
 * order, and `before[r]` counts the rows in view above row r, so row r's top is
 * `before[r]` rows down and an area's rows in view number
 * `before[bottom + 1] - before[top]`.
 */
export type RowLayout = { shown: number[]; before: Int32Array };

export function layoutRows(rows: number, hidden: ReadonlySet<number>): RowLayout {
  const shown: number[] = [];
  const before = new Int32Array(rows + 1);
  for (let r = 0; r < rows; r += 1) {
    before[r] = shown.length;
    if (!hidden.has(r)) shown.push(r);
  }
  before[rows] = shown.length;
  return { shown, before };
}

/** The first row in view from `row` on, going down (step 1) or up (step -1), inside the tab; `row` itself when none is. */
export function nextShown(row: number, step: 1 | -1, hidden: ReadonlySet<number>, rows: number): number {
  for (let r = row; r >= 0 && r < rows; r += step) if (!hidden.has(r)) return r;
  return row;
}

/**
 * One cell along, or with `jump` to the edge of the filled block, as
 * moveFrom does (./navigate.ts), over the rows in view only: up and down, a
 * hidden row is passed over as if it were not there, as in Excel. `filled` is
 * the tab's filled cells as filledPlaces gives them.
 */
export function moveInView(tab: Tab, from: CellPlace, direction: Direction, jump: boolean, filled: Set<string>, layout: RowLayout): CellPlace {
  const { shown, before } = layout;
  if (direction === "left" || direction === "right" || shown.length === tab.rows || shown.length === 0) return moveFrom(tab, from, direction, jump, filled);
  // The rows in view, closed up as if they were the tab's only rows, in the column moved along.
  const col = from.col;
  const closed = new Set<string>();
  shown.forEach((r, i) => {
    if (filled.has(`${r}:${col}`)) closed.add(`${i}:${col}`);
  });
  const at = Math.min(before[Math.min(Math.max(from.row, 0), tab.rows - 1)]!, shown.length - 1);
  const to = moveFrom({ ...tab, rows: shown.length }, { row: at, col }, direction, jump, closed);
  return { row: shown[to.row]!, col };
}

/** The runs of rows in view inside an area, top first, each as an area of its own. */
export function shownRuns(area: CellArea, hidden: ReadonlySet<number>): CellArea[] {
  const runs: CellArea[] = [];
  let start = -1;
  for (let r = area.top; r <= area.bottom + 1; r += 1) {
    const inView = r <= area.bottom && !hidden.has(r);
    if (inView && start < 0) start = r;
    if (!inView && start >= 0) {
      runs.push({ top: start, left: area.left, bottom: r - 1, right: area.right });
      start = -1;
    }
  }
  return runs;
}

/** Whether any row of an area is hidden. */
export function hidesPartOf(area: CellArea, hidden: ReadonlySet<number>): boolean {
  if (hidden.size === 0) return false;
  for (let r = area.top; r <= area.bottom; r += 1) if (hidden.has(r)) return true;
  return false;
}
