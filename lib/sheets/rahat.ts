/**
 * What Rahat reads and changes in a Rahat sheet (the sheet plan,
 * /mnt/project-files/step-4/sheet-plan.md, pull request 6; the bar's tools
 * in lib/agent/tools/documents.ts and sheets.ts):
 *
 * - readSheet: a sheet's cells as the model reads them, tab by tab and row
 *   by row, each cell by its address with what was typed (a formula, or the
 *   value as the person would type it again) and what it shows when that
 *   differs, so "who scored the most in UT1?" is answered from the cells as
 *   the person sees them. A big sheet comes back in parts, read on from a
 *   cell.
 * - sheetFromRows: a new sheet from the rows Rahat writes, each entry what a
 *   person would type into the cell, read as typing is read (./input.ts),
 *   with a bold heading row kept in view when asked, columns wide enough for
 *   their words, and charts.
 * - changeCells: cells typed into one tab of the sheet open on screen, each
 *   only while it still holds what Rahat read, so a cell the person changed
 *   after Rahat read it is never written over (as a document's block is
 *   kept by its fingerprint, lib/documents/editor/edits.ts).
 * - placeChart: a chart of cells on a tab, sitting beside them as Add chart
 *   puts it, moved down past the tab's other charts.
 *
 * Pure: the tools check a change with these before its card, and the
 * server's half makes it with the same ones on the newest saved version.
 */

import { areaName, cellName, MAX_COLS, MAX_ROWS, parseAreaName, parseCellName, type CellArea } from "./address";
import { calculate, type SheetValues } from "./calc";
import { addChart, chartData, MAX_CHARTS, newChart, newChartId, type Chart, type ChartType } from "./chart";
import { setCells, setFreeze, setWidth, styleArea, typedCell, widthOf } from "./edit";
import { formatValue } from "./format";
import { MAX_FORMULA_CHARS } from "./formula";
import { entryFromInput, inputFromCell } from "./input";
import {
  checkSheet,
  DEFAULT_WIDTH,
  holdsContent,
  MAX_CELL_CHARS,
  MAX_TABS,
  NEW_TAB_COLS,
  NEW_TAB_ROWS,
  newTabId,
  tabNameProblem,
  type Cell,
  type Sheet,
  type Tab,
} from "./model";

/** A cell as Rahat reads it: what was typed, or that and what it shows when the two differ. */
export type ReadCell = string | { typed: string; shows: string };

export type ReadTab = {
  id: string;
  name: string;
  /** The cells that hold something, "A1:D7"; null for an empty tab. */
  used: string | null;
  /** The cell this part starts from, when it goes on from an earlier read. */
  from?: string;
  cells: Record<string, ReadCell>;
  charts?: { id: string; type: ChartType; cells: string; title: string | null }[];
};

/** The most characters of one cell a read hands back; the rest is said to be cut. */
export const READ_CELL_CHARS = 2000;

/** The most cells with something in them a sheet Rahat makes holds, and one change of cells changes. */
export const NEW_SHEET_CELLS = 2000;
export const CHANGE_CELLS_MAX = 500;

/** A row's height on the sheet's page, in pixels (components/documents/sheet/SheetGrid.tsx). */
const SCREEN_ROW_PX = 32;
/** A column made wide enough for its words: about 8 pixels a character, up to this. */
const FIT_WIDTH_MAX = 320;

const cut = (text: string) => (text.length > READ_CELL_CHARS ? `${text.slice(0, READ_CELL_CHARS)}… (cut here: the cell goes on)` : text);

/** What a cell shows on the page: its worked-out value in its number format. */
function shownText(cell: Cell, values: SheetValues, tabId: string, address: string): string {
  const v = values.get(tabId)?.get(address) ?? null;
  return formatValue(v, cell.s?.nf);
}

function readCell(cell: Cell, shows: string): ReadCell {
  const typed = inputFromCell(cell);
  return typed === shows ? cut(typed) : { typed: cut(typed), shows: cut(shows) };
}

/** The cells holding something on a tab, in reading order: row by row, then column by column. */
function filled(tab: Tab): { address: string; row: number; col: number; cell: Cell }[] {
  const out: { address: string; row: number; col: number; cell: Cell }[] = [];
  for (const [address, cell] of Object.entries(tab.cells)) {
    const place = parseCellName(address);
    if (place && holdsContent(cell)) out.push({ address, ...place, cell });
  }
  return out.sort((a, b) => a.row - b.row || a.col - b.col);
}

/** "A1:D7": the smallest area holding every cell with something in it; null for an empty tab. */
export function usedArea(tab: Tab): string | null {
  const cells = filled(tab);
  if (cells.length === 0) return null;
  const area: CellArea = { top: Infinity, left: Infinity, bottom: -1, right: -1 };
  for (const c of cells) {
    area.top = Math.min(area.top, c.row);
    area.left = Math.min(area.left, c.col);
    area.bottom = Math.max(area.bottom, c.row);
    area.right = Math.max(area.right, c.col);
  }
  return areaName(area);
}

/**
 * The sheet's cells, from the start or from a cell ("<tab id>!B41", as the
 * last part said), tab by tab, as many as `room` characters hold (at least
 * one cell), and where to read on; null when `from` names no cell of the
 * sheet.
 */
export function readSheet(sheet: Sheet, from: string | null, room: number): { tabs: ReadTab[]; next: string | null } | null {
  let startTab = 0;
  let startAt = { row: 0, col: 0 };
  if (from !== null) {
    const bang = from.lastIndexOf("!");
    const t = sheet.tabs.findIndex((tab) => tab.id === from.slice(0, bang));
    const place = bang > 0 ? parseCellName(from.slice(bang + 1).toUpperCase()) : null;
    if (t < 0 || !place) return null;
    startTab = t;
    startAt = place;
  }
  const values = calculate(sheet);
  const tabs: ReadTab[] = [];
  let chars = 0;
  let any = false;
  for (let t = startTab; t < sheet.tabs.length; t += 1) {
    const tab = sheet.tabs[t]!;
    const goesOn = t === startTab && (startAt.row > 0 || startAt.col > 0);
    const read: ReadTab = { id: tab.id, name: tab.name, used: usedArea(tab), ...(goesOn ? { from: cellName(startAt) } : {}), cells: {} };
    // A tab's charts come with its first part.
    if (!goesOn && tab.charts?.length) read.charts = tab.charts.map((c) => ({ id: c.id, type: c.type, cells: c.range, title: c.title ?? null }));
    chars += JSON.stringify({ id: read.id, name: read.name, used: read.used, charts: read.charts ?? null }).length;
    for (const c of filled(tab)) {
      if (goesOn && (c.row < startAt.row || (c.row === startAt.row && c.col < startAt.col))) continue;
      const entry = readCell(c.cell, shownText(c.cell, values, tab.id, c.address));
      const size = c.address.length + JSON.stringify(entry).length + 4;
      if (any && chars + size > room) {
        tabs.push(read);
        return { tabs, next: `${tab.id}!${c.address}` };
      }
      read.cells[c.address] = entry;
      chars += size;
      any = true;
    }
    tabs.push(read);
  }
  return { tabs, next: null };
}

/** The tab Rahat named, by its id or name; with no name, the only tab. */
export function findTab(sheet: Sheet, asked: string | null): { ok: true; tab: Tab } | { ok: false; why: "which" | "none"; tabs: string[] } {
  const names = sheet.tabs.map((t) => t.name);
  if (asked === null) return sheet.tabs.length === 1 ? { ok: true, tab: sheet.tabs[0]! } : { ok: false, why: "which", tabs: names };
  const key = asked.trim().toLowerCase();
  const tab = sheet.tabs.find((t) => t.id === asked.trim()) ?? sheet.tabs.find((t) => t.name.toLowerCase() === key);
  return tab ? { ok: true, tab } : { ok: false, why: "none", tabs: names };
}

/** A cell's address as Rahat may write it ("b4", "$B$4"), in capitals; null when it is not one inside a tab's limits. */
function addressOf(asked: string): string | null {
  const address = asked.trim().replace(/\$/g, "").toUpperCase();
  return parseCellName(address) ? address : null;
}

/** An area as Rahat may write it ("a1:c7", "$A$1:$C$7"), in capitals, corners top-left first; null when it is not one. */
export function areaOf(asked: string): CellArea | null {
  return parseAreaName(asked.trim().replace(/\$/g, "").toUpperCase());
}

/** Why typed words cannot go into a cell: longer than a cell or a formula holds. */
function tooLong(typed: string): boolean {
  return typed.length > MAX_CELL_CHARS || (typed.startsWith("=") && typed.trim().length > MAX_FORMULA_CHARS);
}

// ─── A new sheet ────────────────────────────────────────────────────────────

/** A tab Rahat writes: its name, its rows from A1 (each entry what a person would type), and whether row 1 names the columns. */
export type NewTab = { name: string; rows: readonly (readonly string[])[]; headings: boolean };
/** A chart Rahat asks for on a new sheet: on which tab, of which cells, its kind and title. */
export type NewChart = { tab: string; type: ChartType; cells: string; title: string | null };

export type MakeRefusal = "too_many_tabs" | "tab_name" | "outside" | "too_many_cells" | "too_long" | "chart_tab" | "chart_cells" | "chart_numbers" | "too_many_charts" | "shape";

/** Columns made wide enough for the words they show, from the usual width up to FIT_WIDTH_MAX. */
function fitWidths(sheet: Sheet, tabId: string): Sheet {
  const tab = sheet.tabs.find((t) => t.id === tabId)!;
  const values = calculate(sheet);
  const longest = new Map<number, number>();
  for (const c of filled(tab)) {
    const text = shownText(c.cell, values, tab.id, c.address);
    const size = Math.max(...text.split("\n").map((l) => l.length)) * (c.cell.s?.b ? 9 : 8) + 20;
    longest.set(c.col, Math.max(longest.get(c.col) ?? 0, size));
  }
  let out = sheet;
  for (const [col, px] of longest) {
    const width = Math.min(FIT_WIDTH_MAX, Math.round(px));
    if (width > DEFAULT_WIDTH) out = setWidth(out, tabId, col, width);
  }
  return out;
}

/**
 * A sheet made from the tabs Rahat wrote, or why not. Each entry is read
 * as typing into the cell is read (a number, a date written day first, a
 * per cent, TRUE or FALSE, words, or a formula starting with "="). An empty
 * list of tabs makes the empty sheet New sheet makes.
 */
export function sheetFromRows(
  tabs: readonly NewTab[],
  charts: readonly NewChart[] = [],
  ids: { tab: () => string; chart: () => string } = { tab: newTabId, chart: newChartId },
): { ok: true; sheet: Sheet } | { ok: false; why: MakeRefusal; tab?: string } {
  if (tabs.length > MAX_TABS) return { ok: false, why: "too_many_tabs" };
  let sheet: Sheet = { type: "sheet", version: 1, tabs: [] };
  let count = 0;
  const source = tabs.length > 0 ? tabs : [{ name: "Sheet 1", rows: [], headings: false }];
  for (const t of source) {
    const name = t.name.trim();
    if (tabNameProblem(sheet, name)) return { ok: false, why: "tab_name", tab: name };
    if (t.rows.length > MAX_ROWS || t.rows.some((r) => r.length > MAX_COLS)) return { ok: false, why: "outside", tab: name };
    if (t.rows.some((row) => row.some(tooLong))) return { ok: false, why: "too_long", tab: name };
    const cells: Record<string, Cell> = {};
    let widest = 0;
    t.rows.forEach((row, r) => {
      row.forEach((typed, c) => {
        if (typed.trim() === "") return;
        widest = Math.max(widest, c + 1);
        const entry = entryFromInput(typed);
        const cell = typedCell(undefined, entry.cell, entry.nf);
        if (cell) cells[cellName({ row: r, col: c })] = cell;
      });
    });
    count += Object.keys(cells).length;
    if (count > NEW_SHEET_CELLS) return { ok: false, why: "too_many_cells" };
    const tab: Tab = { id: ids.tab(), name, rows: Math.max(NEW_TAB_ROWS, t.rows.length), cols: Math.max(NEW_TAB_COLS, widest), cells };
    sheet = { ...sheet, tabs: [...sheet.tabs, tab] };
    if (t.headings && widest > 0) {
      sheet = styleArea(sheet, tab.id, { top: 0, left: 0, bottom: 0, right: widest - 1 }, { b: true });
      sheet = setFreeze(sheet, tab.id, true);
    }
    sheet = fitWidths(sheet, tab.id);
  }
  for (const c of charts) {
    const found = findTab(sheet, c.tab);
    if (!found.ok) return { ok: false, why: "chart_tab", tab: c.tab };
    const placed = placeChart(sheet, found.tab.id, c.type, c.cells, c.title, ids.chart());
    if (!placed.ok) return { ok: false, why: placed.why === "full" ? "too_many_charts" : placed.why === "numbers" ? "chart_numbers" : "chart_cells", tab: found.tab.name };
    sheet = placed.sheet;
  }
  const checked = checkSheet(sheet);
  return checked.ok ? { ok: true, sheet: checked.sheet } : { ok: false, why: "shape" };
}

// ─── Cells typed into the sheet open on screen ──────────────────────────────

/** One cell Rahat types into: its address, what it types (empty to empty it), and what it held when Rahat read it (null for empty). */
export type CellChange = { cell: string; typed: string; was: string | null };

export type ChangeRefusal = "outside" | "twice" | "too_long" | "changed";

/** Whether a cell still holds what Rahat read: what was typed in it, or what it shows; nothing, for a cell read as empty. */
function stillHolds(cell: Cell | undefined, shows: string, was: string | null): boolean {
  const w = (was ?? "").trim();
  if (!holdsContent(cell)) return w === "";
  return w !== "" && (w === inputFromCell(cell).trim() || w === shows.trim());
}

/**
 * The sheet with cells of one tab typed into, keeping each cell's look, or
 * why not: an address outside the tab's limits, a cell named twice, words
 * longer than a cell holds, or cells holding something other than what
 * Rahat read (all of them named, so it reads them again).
 */
export function changeCells(sheet: Sheet, tabId: string, changes: readonly CellChange[]): { ok: true; sheet: Sheet; cells: string[] } | { ok: false; why: ChangeRefusal; cells: string[] } {
  const tab = sheet.tabs.find((t) => t.id === tabId);
  if (!tab) return { ok: false, why: "outside", cells: [] };
  const values = calculate(sheet);
  const set: Record<string, Cell | null> = {};
  const changed: string[] = [];
  for (const c of changes) {
    const address = addressOf(c.cell);
    if (!address) return { ok: false, why: "outside", cells: [c.cell] };
    if (address in set) return { ok: false, why: "twice", cells: [address] };
    if (tooLong(c.typed)) return { ok: false, why: "too_long", cells: [address] };
    const before = tab.cells[address];
    if (!stillHolds(before, before ? shownText(before, values, tab.id, address) : "", c.was)) changed.push(address);
    const entry = entryFromInput(c.typed.trim() === "" ? "" : c.typed);
    set[address] = typedCell(before, entry.cell, entry.nf);
  }
  if (changed.length > 0) return { ok: false, why: "changed", cells: changed };
  const next = setCells(sheet, tabId, set);
  const checked = checkSheet(next);
  if (!checked.ok) return { ok: false, why: "outside", cells: Object.keys(set) };
  return { ok: true, sheet: checked.sheet, cells: Object.keys(set) };
}

/** What cells show now, for Rahat to tell the person (an error such as #NAME? included), up to `max` of them. */
export function shownCells(sheet: Sheet, tabId: string, addresses: readonly string[], max = 50): { cell: string; shows: string }[] {
  const tab = sheet.tabs.find((t) => t.id === tabId);
  if (!tab) return [];
  const values = calculate(sheet);
  return addresses.slice(0, max).map((address) => {
    const cell = tab.cells[address];
    return { cell: address, shows: cell && holdsContent(cell) ? shownText(cell, values, tab.id, address) : "" };
  });
}

// ─── A chart ────────────────────────────────────────────────────────────────

/** The cells a chart covers on the grid, roughly: its corner's cell, and as many columns and rows as its size reaches. */
function footprint(tab: Tab, c: Pick<Chart, "row" | "col" | "dx" | "dy" | "w" | "h">): CellArea {
  let right = c.col;
  for (let reach = widthOf(tab, c.col) - c.dx; reach < c.w && right + 1 < tab.cols; right += 1) reach += widthOf(tab, right + 1);
  return { top: c.row, left: c.col, bottom: c.row + Math.ceil((c.dy + c.h) / SCREEN_ROW_PX) - 1, right };
}

const overlap = (a: CellArea, b: CellArea) => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;

/**
 * The sheet with a chart of `cells` on a tab, beside them as Add chart puts
 * it and below any chart already there, or why not: cells not written as
 * an area inside the tab, cells with no numbers to draw, or a tab holding
 * its ten charts.
 */
export function placeChart(
  sheet: Sheet,
  tabId: string,
  type: ChartType,
  cells: string,
  title: string | null,
  id: string = newChartId(),
): { ok: true; sheet: Sheet; chart: Chart } | { ok: false; why: "cells" | "numbers" | "full" } {
  const tab = sheet.tabs.find((t) => t.id === tabId);
  const area = areaOf(cells);
  if (!tab || !area || area.bottom >= tab.rows || area.right >= tab.cols) return { ok: false, why: "cells" };
  if ((tab.charts?.length ?? 0) >= MAX_CHARTS) return { ok: false, why: "full" };
  if (chartData(tab, calculate(sheet), area).problem === "no_numbers") return { ok: false, why: "numbers" };
  const chart: Chart = { ...newChart(tab, area, id), type, ...(title && title.trim() ? { title: title.trim() } : {}) };
  // Below the tab's charts it would sit on, as long as the tab has rows for it.
  for (let moved = true; moved; ) {
    moved = false;
    const under = (tab.charts ?? []).find((c) => overlap(footprint(tab, c), footprint(tab, chart)));
    const row = under ? footprint(tab, under).bottom + 2 : chart.row;
    if (under && row < tab.rows && row > chart.row) {
      chart.row = row;
      moved = true;
    }
  }
  return { ok: true, sheet: addChart(sheet, tabId, chart), chart };
}
