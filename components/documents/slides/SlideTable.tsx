"use client";

/**
 * A table on the slide being edited (the slides plan, section 9 of
 * docs/documents-plan.md, pull request 3), typed in cell by cell as in
 * PowerPoint and Google Slides: Tab moves to the next cell and Shift+Tab back,
 * Tab in the last cell adds a row, Enter starts a new line in the cell, and
 * Escape leaves the table with it still selected. It is drawn exactly as
 * SlideView draws a table (tableStyle and cellStyle), so the words keep their
 * size and place when typing stops.
 *
 * Each cell is a plain-text editable box the browser keeps: React fills it
 * once, when the table opens, and from then on only reads it, so the cursor
 * never jumps while the slide editor saves each change. Adding or deleting a
 * row or a column opens the table again (the editor changes its key), so the
 * cells always match the table's shape.
 */

import { useLayoutEffect, useRef, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import type { ThemeLook } from "@/lib/slides/look";
import { MAX_TABLE_CELL_CHARS, type TableBox } from "@/lib/slides/model";
import { nextCell } from "@/lib/slides/table";
import { SLIDES_WORDS as w } from "@/lib/slides/words";
import { cellStyle, tableStyle } from "./SlideView";

/** A cell of a table: its row and column, from 0. */
export type CellAt = { r: number; c: number };

/** The cell a click or a tap landed in, from the cells SlideView and this table mark. */
export function cellUnder(target: EventTarget | null): CellAt | null {
  const el = target instanceof Element ? target.closest<HTMLElement>("[data-cell]") : null;
  const [r, c] = (el?.dataset.cell ?? "").split("-").map(Number);
  return r !== undefined && c !== undefined && Number.isInteger(r) && Number.isInteger(c) ? { r, c } : null;
}

/** Puts the cursor after a cell's words, or selects them all, as Tab does in PowerPoint. */
function placeCursor(el: HTMLElement, all: boolean) {
  const selection = el.ownerDocument.getSelection();
  if (!selection) return;
  if (all) {
    selection.selectAllChildren(el);
    return;
  }
  const range = el.ownerDocument.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

/** A cell's words as typed: line breaks as "\n". */
const wordsOf = (el: HTMLElement) => el.innerText.replace(/\r\n?/g, "\n");

function Cell({
  words,
  label,
  style,
  at,
  register,
  onWords,
  onFocus,
  onKey,
}: {
  words: string;
  label: string;
  style: CSSProperties;
  at: string;
  register: (el: HTMLDivElement | null) => void;
  onWords: (words: string) => void;
  onFocus: () => void;
  onKey: (e: KeyboardEvent<HTMLDivElement>) => void;
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const first = useRef(words);
  // Filled once; the browser keeps the words from then on.
  useLayoutEffect(() => {
    if (el.current) el.current.textContent = first.current;
  }, []);

  const input = (e: FormEvent<HTMLDivElement>) => {
    const cell = e.currentTarget;
    let typed = wordsOf(cell);
    if (typed.length > MAX_TABLE_CELL_CHARS) {
      typed = typed.slice(0, MAX_TABLE_CELL_CHARS);
      cell.textContent = typed;
      placeCursor(cell, false);
    }
    onWords(typed);
  };

  return (
    <div
      ref={(node) => {
        el.current = node;
        register(node);
      }}
      data-cell={at}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={label}
      spellCheck
      onInput={input}
      onFocus={onFocus}
      onKeyDown={onKey}
      className="cursor-text focus:ring-2 focus:ring-inset focus:ring-primary"
      style={style}
    />
  );
}

export default function SlideTable({
  box,
  look,
  scale,
  label,
  start,
  onCell,
  onAt,
  onPastEnd,
  onLeave,
}: {
  box: TableBox;
  look: ThemeLook;
  scale: number;
  /** What a screen reader calls the table: "Table, slide 2 of 5." */
  label: string;
  /** The cell to start in, with the cursor after its words. */
  start: CellAt;
  onCell: (at: CellAt, words: string) => void;
  /** The cell the cursor is in now, for the row and column buttons. */
  onAt: (at: CellAt) => void;
  /** Tab in the last cell: the editor adds a row and opens the table again in its first cell. */
  onPastEnd: () => void;
  /** Escape: back to the table selected. */
  onLeave: () => void;
}) {
  const cells = useRef(new Map<string, HTMLDivElement | null>());

  const enter = (at: CellAt, all: boolean) => {
    const el = cells.current.get(`${at.r}-${at.c}`);
    if (!el) return;
    el.focus({ preventScroll: true });
    placeCursor(el, all);
  };

  useLayoutEffect(() => {
    const r = Math.min(start.r, box.cells.length - 1);
    const c = Math.min(start.c, (box.cells[0]?.length ?? 1) - 1);
    enter({ r, c }, false);
    // Only when the table opens: the editor gives it a new key to start again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const key = (e: KeyboardEvent<HTMLDivElement>, at: CellAt) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onLeave();
      return;
    }
    if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const to = nextCell(box, at, e.shiftKey);
    if (to) enter(to, true);
    else if (!e.shiftKey) onPastEnd();
  };

  return (
    <div role="group" aria-label={label} style={tableStyle(box, look, scale)}>
      {box.cells.flatMap((row, r) =>
        row.map((words, c) => {
          const at = `${r}-${c}`;
          return (
            <Cell
              key={at}
              at={at}
              words={words}
              label={w.cell(r + 1, c + 1, box.header && r === 0)}
              style={cellStyle(box, r, look, scale)}
              register={(el) => {
                cells.current.set(at, el);
              }}
              onWords={(typed) => onCell({ r, c }, typed)}
              onFocus={() => onAt({ r, c })}
              onKey={(e) => key(e, { r, c })}
            />
          );
        }),
      )}
    </div>
  );
}
