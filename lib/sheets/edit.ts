/**
 * The small changes a person makes on a Rahat sheet's page (the sheet plan,
 * /mnt/project-files/step-4/sheet-plan.md, pull requests 2 and 3): typing
 * into cells and emptying them, pasting a block of cells, a cell's look
 * (bold, alignment, number format), adding a tab, adding rows at the bottom,
 * a column's width, and keeping the heading row in view. The changes that move cells
 * (rows and columns added or removed, sorting, a tab renamed or removed)
 * are in ./shift.ts.
 *
 * Every change returns a new sheet and leaves the one given untouched, so
 * the page keeps the old one for Undo. A grid grows to hold what is typed
 * or pasted into it, up to its limits (1,000 rows, 52 columns). Pure.
 */

import { cellName, columnName, MAX_COLS, MAX_ROWS, parseCellName, type CellArea, type CellPlace } from "./address";
import { tidyStyle, type CellStyle, type NumberFormat } from "./format";
import { DEFAULT_WIDTH, MAX_TABS, MAX_WIDTH, MIN_WIDTH, NEW_TAB_COLS, NEW_TAB_ROWS, newTabId, nextTabName, type Cell, type Sheet, type Tab } from "./model";
import { translateFormula } from "./shift";

/** The area between two corners, whichever way round they are. */
export function areaBetween(a: CellPlace, b: CellPlace): CellArea {
  return { top: Math.min(a.row, b.row), left: Math.min(a.col, b.col), bottom: Math.max(a.row, b.row), right: Math.max(a.col, b.col) };
}

export function inArea(area: CellArea, row: number, col: number): boolean {
  return row >= area.top && row <= area.bottom && col >= area.left && col <= area.right;
}

/** How many rows and columns an area spans. */
export function areaSize(area: CellArea): { rows: number; cols: number } {
  return { rows: area.bottom - area.top + 1, cols: area.right - area.left + 1 };
}

function withTab(sheet: Sheet, tabId: string, change: (tab: Tab) => Tab): Sheet {
  return { ...sheet, tabs: sheet.tabs.map((t) => (t.id === tabId ? change(t) : t)) };
}

/**
 * Cells set (a cell) or emptied (null), by address, on one tab. The tab's
 * grid grows to hold a cell set past its last row or column; an address
 * outside the limits is left out.
 */
export function setCells(sheet: Sheet, tabId: string, changes: Record<string, Cell | null>): Sheet {
  return withTab(sheet, tabId, (tab) => {
    const cells = { ...tab.cells };
    let rows = tab.rows;
    let cols = tab.cols;
    for (const [address, cell] of Object.entries(changes)) {
      const place = parseCellName(address);
      if (!place || address !== address.toUpperCase()) continue;
      if (cell === null) {
        delete cells[address];
        continue;
      }
      cells[address] = cell;
      rows = Math.max(rows, place.row + 1);
      cols = Math.max(cols, place.col + 1);
    }
    return { ...tab, cells, rows, cols };
  });
}

/**
 * What a cell becomes when something is typed into it: the new content with
 * the cell's look kept, as in Excel; a date or a per cent typed into a cell
 * with no number format gets the one that writes it back the same way. An
 * empty entry leaves only the look, or nothing.
 */
export function typedCell(before: Cell | undefined, content: Cell | null, nf?: NumberFormat): Cell | null {
  const style = tidyStyle({ ...(before?.s ?? {}), ...(nf && !before?.s?.nf ? { nf } : {}) });
  if (!content) return style ? { s: style } : null;
  return style ? { ...content, s: style } : content;
}

/** Every cell of an area emptied (Delete): what they held goes, their look stays, as in Excel. */
export function clearArea(sheet: Sheet, tabId: string, area: CellArea): Sheet {
  return withTab(sheet, tabId, (tab) => {
    const cells: Record<string, Cell> = {};
    for (const [address, cell] of Object.entries(tab.cells)) {
      const place = parseCellName(address);
      if (place && inArea(area, place.row, place.col)) {
        if (cell.s) cells[address] = { s: cell.s };
        continue;
      }
      cells[address] = cell;
    }
    return { ...tab, cells };
  });
}

/** Whether any cell of an area holds something. */
export function areaHasCells(tab: Tab, area: CellArea): boolean {
  return Object.keys(tab.cells).some((address) => {
    const place = parseCellName(address);
    return place !== null && inArea(area, place.row, place.col);
  });
}

/**
 * The most cells a change of look gives a look to while they are empty. A
 * larger area (whole columns, the whole tab) changes only the cells that
 * hold something, so formatting a whole tab cannot fill its 2 MB with empty
 * cells.
 */
export const STYLE_EMPTY_CELLS = 5000;

/** A change of look: bold on or off, an alignment, a number format; null takes that part back to the usual. */
export type StyleChange = { b?: boolean; al?: CellStyle["al"] | null; nf?: NumberFormat | null };

/** The cells of an area given a look. */
export function styleArea(sheet: Sheet, tabId: string, area: CellArea, change: StyleChange): Sheet {
  return withTab(sheet, tabId, (tab) => {
    const cells = { ...tab.cells };
    const restyle = (address: string) => {
      const cell = cells[address];
      const next: CellStyle = { ...(cell?.s ?? {}) };
      if (change.b !== undefined) {
        if (change.b) next.b = true;
        else delete next.b;
      }
      if (change.al !== undefined) {
        if (change.al) next.al = change.al;
        else delete next.al;
      }
      if (change.nf !== undefined) {
        if (change.nf) next.nf = change.nf;
        else delete next.nf;
      }
      const style = tidyStyle(next);
      const { s: _old, ...content } = cell ?? {};
      void _old;
      const kept: Cell | null = content.v !== undefined || content.f !== undefined ? (style ? { ...content, s: style } : content) : style ? { s: style } : null;
      if (kept) cells[address] = kept;
      else delete cells[address];
    };
    const size = areaSize(area);
    if (size.rows * size.cols <= STYLE_EMPTY_CELLS) {
      for (let r = area.top; r <= area.bottom; r += 1) for (let c = area.left; c <= area.right; c += 1) restyle(cellName({ row: r, col: c }));
    } else {
      for (const address of Object.keys(tab.cells)) {
        const place = parseCellName(address);
        if (place && inArea(area, place.row, place.col)) restyle(address);
      }
    }
    return { ...tab, cells };
  });
}

/** The heading row kept in view while the rest scroll, or not. */
export function setFreeze(sheet: Sheet, tabId: string, on: boolean): Sheet {
  return withTab(sheet, tabId, (tab) => {
    const next: Tab = { ...tab, freeze: 1 };
    if (!on) delete next.freeze;
    return next;
  });
}

/**
 * A block of cells, as copied or as read from pasted text: rows of cells,
 * null for an empty one. `from` is where it was copied from on a Rahat
 * sheet, so its formulas move by the distance pasted, as in Excel; a block
 * that was cut, or read from text, keeps its formulas as they are. `rows`
 * names the row each of the block's rows came from, when they were not side
 * by side (rows hidden by a filter were left out, ./filter.ts).
 */
export type Block = { cells: (Cell | null)[][]; from?: CellPlace; rows?: number[] };

/** The cells of an area, as Copy takes them, leaving out the rows in `skip` (those a filter hides). */
export function blockOf(tab: Tab, area: CellArea, skip?: ReadonlySet<number>): Block {
  const cells: (Cell | null)[][] = [];
  const rows: number[] = [];
  for (let r = area.top; r <= area.bottom; r += 1) {
    if (skip?.has(r)) continue;
    const row: (Cell | null)[] = [];
    for (let c = area.left; c <= area.right; c += 1) row.push(tab.cells[cellName({ row: r, col: c })] ?? null);
    cells.push(row);
    rows.push(r);
  }
  const block: Block = { cells, from: { row: area.top, col: area.left } };
  return rows.length === area.bottom - area.top + 1 ? block : { ...block, rows };
}

export type Pasted = {
  sheet: Sheet;
  /** The cells pasted into, to select them afterwards. */
  area: CellArea;
  /** Some of the block lay past the tab's limits and was left out. */
  cut: boolean;
};

/**
 * A block pasted with its top-left corner at `at`. When the cells selected
 * (`selected`) are a whole number of the block's size, as when one copied
 * cell is pasted into a column, the block repeats to fill them, as in Excel.
 */
export function pasteBlock(sheet: Sheet, tabId: string, at: CellPlace, block: Block, selected?: CellArea): Pasted {
  const height = block.cells.length;
  const width = Math.max(0, ...block.cells.map((r) => r.length));
  const none = { sheet, area: { top: at.row, left: at.col, bottom: at.row, right: at.col }, cut: false };
  if (height === 0 || width === 0) return none;
  let target: CellArea = { top: at.row, left: at.col, bottom: at.row + height - 1, right: at.col + width - 1 };
  if (selected) {
    const size = areaSize(selected);
    if ((size.rows > height || size.cols > width) && size.rows % height === 0 && size.cols % width === 0) target = selected;
  }
  const bottom = Math.min(target.bottom, MAX_ROWS - 1);
  const right = Math.min(target.right, MAX_COLS - 1);
  const cut = bottom < target.bottom || right < target.right;
  const changes: Record<string, Cell | null> = {};
  for (let r = target.top; r <= bottom; r += 1) {
    for (let c = target.left; c <= right; c += 1) {
      const i = (r - target.top) % height;
      const j = (c - target.left) % width;
      const cell = block.cells[i]?.[j] ?? null;
      if (cell && cell.f !== undefined && block.from) {
        changes[cellName({ row: r, col: c })] = { ...cell, f: translateFormula(cell.f, r - (block.rows?.[i] ?? block.from.row + i), c - (block.from.col + j)) };
      } else {
        changes[cellName({ row: r, col: c })] = cell;
      }
    }
  }
  return { sheet: setCells(sheet, tabId, changes), area: { top: target.top, left: target.left, bottom, right }, cut };
}

/** Another tab, "Sheet N", after the last one; null when the sheet has its ten. */
export function addTab(sheet: Sheet, tabId: string = newTabId()): { sheet: Sheet; tabId: string } | null {
  if (sheet.tabs.length >= MAX_TABS) return null;
  const tab: Tab = { id: tabId, name: nextTabName(sheet), rows: NEW_TAB_ROWS, cols: NEW_TAB_COLS, cells: {} };
  return { sheet: { ...sheet, tabs: [...sheet.tabs, tab] }, tabId };
}

/** Rows added at the bottom of a tab, as many as asked up to the limit of 1,000. */
export function addRows(sheet: Sheet, tabId: string, count: number): Sheet {
  return withTab(sheet, tabId, (tab) => ({ ...tab, rows: Math.min(MAX_ROWS, tab.rows + Math.max(0, count)) }));
}

/** A column's width on screen, in pixels. */
export function widthOf(tab: Tab, col: number): number {
  return tab.widths?.[columnName(col)] ?? DEFAULT_WIDTH;
}

/** A column given a width, kept within the limits; the usual width is not kept at all. */
export function setWidth(sheet: Sheet, tabId: string, col: number, px: number): Sheet {
  return withTab(sheet, tabId, (tab) => {
    const width = Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, px)));
    const widths = { ...(tab.widths ?? {}) };
    if (width === DEFAULT_WIDTH) delete widths[columnName(col)];
    else widths[columnName(col)] = width;
    const next: Tab = { ...tab, widths };
    if (Object.keys(widths).length === 0) delete next.widths;
    return next;
  });
}
