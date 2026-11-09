/**
 * Moving around a Rahat sheet with the keyboard, as in Excel (the sheet
 * plan, pull request 2): an arrow moves one cell; with Ctrl (Cmd on a Mac)
 * it jumps to the edge of the block of filled cells, or to the next filled
 * cell, or to the grid's edge when there is none; Ctrl+End goes to the last
 * cell in use. Pure.
 */

import { parseCellName, type CellPlace } from "./address";
import { holdsContent, type Tab } from "./model";

export type Direction = "up" | "down" | "left" | "right";

const STEP: Record<Direction, { row: number; col: number }> = {
  up: { row: -1, col: 0 },
  down: { row: 1, col: 0 },
  left: { row: 0, col: -1 },
  right: { row: 0, col: 1 },
};

/** A place kept inside the tab's grid. */
export function clampPlace(tab: Pick<Tab, "rows" | "cols">, place: CellPlace): CellPlace {
  return { row: Math.min(Math.max(0, place.row), tab.rows - 1), col: Math.min(Math.max(0, place.col), tab.cols - 1) };
}

/** The filled cells of a tab, as "row:col", for jumping. A cell with only a look is empty. */
export function filledPlaces(tab: Tab): Set<string> {
  const filled = new Set<string>();
  for (const [address, cell] of Object.entries(tab.cells)) {
    if (!holdsContent(cell)) continue;
    const p = parseCellName(address);
    if (p) filled.add(`${p.row}:${p.col}`);
  }
  return filled;
}

/** One cell along, or with `jump` to the edge of the filled block, as Ctrl+arrow does in Excel. */
export function moveFrom(tab: Tab, from: CellPlace, direction: Direction, jump = false, filled: Set<string> = filledPlaces(tab)): CellPlace {
  const step = STEP[direction];
  const inside = (p: CellPlace) => p.row >= 0 && p.row < tab.rows && p.col >= 0 && p.col < tab.cols;
  const next = (p: CellPlace) => ({ row: p.row + step.row, col: p.col + step.col });
  if (!jump) return clampPlace(tab, next(from));
  const isFilled = (p: CellPlace) => filled.has(`${p.row}:${p.col}`);
  let at = from;
  let ahead = next(at);
  if (!inside(ahead)) return at;
  if (isFilled(at) && isFilled(ahead)) {
    // Inside a block: go to its last filled cell.
    while (inside(ahead) && isFilled(ahead)) {
      at = ahead;
      ahead = next(at);
    }
    return at;
  }
  // From an empty cell, or the block's edge: the next filled cell, or the grid's edge.
  at = ahead;
  while (!isFilled(at)) {
    const after = next(at);
    if (!inside(after)) return at;
    at = after;
  }
  return at;
}

/** The last row and column that hold anything (Ctrl+End), or A1 for an empty tab. */
export function lastUsed(tab: Tab): CellPlace {
  let row = 0;
  let col = 0;
  for (const [address, cell] of Object.entries(tab.cells)) {
    if (!holdsContent(cell)) continue;
    const p = parseCellName(address);
    if (!p) continue;
    row = Math.max(row, p.row);
    col = Math.max(col, p.col);
  }
  return clampPlace(tab, { row, col });
}
