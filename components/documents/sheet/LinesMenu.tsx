"use client";

/**
 * The rows and columns menu of a Rahat sheet (the sheet plan, pull request
 * 2): add rows above or below the cells selected, columns to their left or
 * right, as many as are selected, delete their rows or columns, or clear
 * them. While the filter hides some of the rows selected, the rows counted,
 * added and deleted are those in view only. It opens where the person
 * right-clicks the grid or its headings, or
 * under the toolbar's Rows and columns button, and works with the keyboard:
 * the arrows move through it, Escape closes it. Whole rows selected offer
 * only the row actions, and whole columns only the column actions (#688).
 */

import { useEffect, useRef, type KeyboardEvent } from "react";
import { columnName, type CellArea } from "@/lib/sheets/address";
import type { Axis } from "@/lib/sheets/shift";
import { SHEET_WORDS as sw } from "@/lib/sheets/words";

export type LinesAction = "rowsAbove" | "rowsBelow" | "deleteRows" | "colsLeft" | "colsRight" | "deleteCols" | "clear";

export default function LinesMenu({
  area,
  lines,
  shownRows,
  at,
  onAction,
  onClose,
}: {
  /** The cells selected: the menu names their rows and columns. */
  area: CellArea;
  /** Whether it offers the row actions, the column actions or both (`linesOffered` in lib/sheets/shift.ts). */
  lines: Axis[];
  /** How many of the rows selected are in view, when the filter hides some of them. */
  shownRows?: number;
  /** Where it opens, in the window's own pixels. */
  at: { x: number; y: number };
  onAction: (action: LinesAction) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const rows = shownRows ?? area.bottom - area.top + 1;
  const cols = area.right - area.left + 1;
  type Entry = { action: LinesAction; label: string };
  // Each group after the first is set off by a line above it.
  const offered: Entry[][] = [
    lines.includes("rows")
      ? [
          { action: "rowsAbove", label: sw.insertRowsAbove(rows) },
          { action: "rowsBelow", label: sw.insertRowsBelow(rows) },
          { action: "deleteRows", label: shownRows === undefined ? sw.deleteRows(area.top + 1, area.bottom + 1) : sw.deleteShownRows(rows) },
        ]
      : [],
    lines.includes("cols")
      ? [
          { action: "colsLeft", label: sw.insertColsLeft(cols) },
          { action: "colsRight", label: sw.insertColsRight(cols) },
          { action: "deleteCols", label: sw.deleteCols(columnName(area.left), columnName(area.right)) },
        ]
      : [],
    [{ action: "clear", label: sw.clearCells }],
  ];
  const groups = offered.filter((group) => group.length > 0);
  const entries = groups.flat();
  const groupStarts = new Set(groups.slice(1).map((group) => group[0].action));

  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", away);
    items.current[0]?.focus();
    return () => document.removeEventListener("pointerdown", away);
  }, [onClose]);

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const now = items.current.findIndex((b) => b === document.activeElement);
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (now + (e.key === "ArrowDown" ? 1 : entries.length - 1)) % entries.length;
      items.current[next]?.focus();
    }
  }

  // Kept inside the window, whichever corner it opens from.
  const left = Math.max(8, Math.min(at.x, (typeof window === "undefined" ? 1440 : window.innerWidth) - 296));
  const top = Math.max(8, Math.min(at.y, (typeof window === "undefined" ? 900 : window.innerHeight) - 360));

  return (
    <div
      ref={box}
      role="menu"
      aria-label={sw.linesMenu}
      onKeyDown={onKey}
      style={{ left, top }}
      className="fixed z-50 flex w-72 flex-col rounded-md border border-edge bg-sheet py-1 shadow-lg"
    >
      {entries.map((entry, i) => (
        <button
          key={entry.action}
          ref={(el) => {
            items.current[i] = el;
          }}
          type="button"
          role="menuitem"
          className={`flex min-h-[40px] cursor-pointer items-center px-4 text-left text-[15px] text-text hover:bg-text/[0.06] focus:outline-none focus-visible:bg-text/[0.06] ${
            groupStarts.has(entry.action) ? "border-t border-border" : ""
          }`}
          onClick={() => onAction(entry.action)}
        >
          {entry.label}
        </button>
      ))}
    </div>
  );
}
