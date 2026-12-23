"use client";

/**
 * The filter's menu for one column of a Rahat sheet (lib/sheets/filter.ts):
 * the values the column shows below row 1, each once with how many rows show
 * it, ticked to show and unticked to hide, as Excel's and Google Sheets'
 * filter lists them. A box finds a value in a long list (a class's names);
 * Select all and Clear tick or untick the values listed. OK sets the filter,
 * Cancel or Escape leaves it as it was; with every value ticked, OK takes the
 * column out of the filter. Nothing here is saved: the filter is the person's
 * own view.
 */

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { FilterChoice } from "@/lib/sheets/filter";
import { SHEET_WORDS as sw } from "@/lib/sheets/words";

const SMALL =
  "inline-flex min-h-[40px] items-center rounded-md px-3 text-[15px] font-medium text-text hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 cursor-pointer disabled:cursor-default disabled:opacity-50";

/** A value as the list names it: a blank cell is "(Blank)". */
const nameOf = (text: string) => (text === "" ? sw.filterBlank : text);

export default function FilterMenu({
  letter,
  choices,
  allowed,
  at,
  onApply,
  onClose,
}: {
  /** The column's letter, to name it. */
  letter: string;
  /** The values the column shows, as filterChoices lists them. */
  choices: FilterChoice[];
  /** The values it shows now, or undefined when the column is not filtered and every value shows. */
  allowed?: string[];
  /** Where it opens, in the window's own pixels. */
  at: { x: number; y: number };
  /** The values to show, or null for every value. */
  onApply: (allowed: string[] | null) => void;
  onClose: () => void;
}) {
  const ids = useId();
  const box = useRef<HTMLDivElement>(null);
  const findBox = useRef<HTMLInputElement>(null);
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(allowed ?? choices.map((c) => c.text)));
  const [find, setFind] = useState("");
  const listed = useMemo(() => {
    const q = find.trim().toLowerCase();
    return q ? choices.filter((c) => nameOf(c.text).toLowerCase().includes(q)) : choices;
  }, [choices, find]);
  const anyTicked = choices.some((c) => ticked.has(c.text));

  useEffect(() => {
    // A press outside closes it; the column's own filter button opens and closes it itself.
    const away = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (box.current?.contains(target) || target?.closest?.("[data-filter-of]")) return;
      onClose();
    };
    document.addEventListener("pointerdown", away);
    findBox.current?.focus();
    return () => document.removeEventListener("pointerdown", away);
  }, [onClose]);

  function tick(text: string, on: boolean) {
    setTicked((was) => {
      const next = new Set(was);
      if (on) next.add(text);
      else next.delete(text);
      return next;
    });
  }

  function tickListed(on: boolean) {
    setTicked((was) => {
      const next = new Set(was);
      for (const c of listed) {
        if (on) next.add(c.text);
        else next.delete(c.text);
      }
      return next;
    });
  }

  function apply() {
    if (!anyTicked) return;
    const shown = choices.filter((c) => ticked.has(c.text)).map((c) => c.text);
    onApply(shown.length === choices.length ? null : shown);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }

  // Kept inside the window, whichever corner it opens from.
  const left = Math.max(8, Math.min(at.x, (typeof window === "undefined" ? 1440 : window.innerWidth) - 336));
  const top = Math.max(8, Math.min(at.y, (typeof window === "undefined" ? 900 : window.innerHeight) - 520));

  return (
    <div
      ref={box}
      role="dialog"
      aria-labelledby={`${ids}-title`}
      onKeyDown={onKey}
      style={{ left, top }}
      className="fixed z-50 flex w-80 flex-col gap-2 rounded-md border border-edge bg-sheet p-3 shadow-lg"
    >
      <p id={`${ids}-title`} className="text-[15px] font-semibold text-text">
        {sw.filterMenu(letter)}
      </p>
      <label htmlFor={`${ids}-find`} className="sr-only">
        {sw.filterFind}
      </label>
      <input
        ref={findBox}
        id={`${ids}-find`}
        type="search"
        value={find}
        placeholder={sw.filterFind}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setFind(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            apply();
          }
        }}
        className="min-h-[40px] rounded-md border border-edge bg-bg px-3 text-[15px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      />
      <div className="flex items-center gap-1">
        <button type="button" className={SMALL} disabled={listed.length === 0} onClick={() => tickListed(true)}>
          {sw.filterAll}
        </button>
        {/* delete-confirm-allow: unticks every value in the filter; no cell changes. */}
        <button type="button" className={SMALL} disabled={listed.length === 0} onClick={() => tickListed(false)}>
          {sw.filterNone}
        </button>
      </div>
      {listed.length === 0 ? (
        <p className="px-1 py-2 text-[15px] text-muted">{sw.filterNoMatch}</p>
      ) : (
        <ul className="flex max-h-64 flex-col overflow-auto rounded-md border border-border">
          {listed.map((c) => (
            <li key={c.text}>
              <label className="flex min-h-[40px] cursor-pointer items-center gap-3 px-3 hover:bg-text/[0.04]">
                <input type="checkbox" checked={ticked.has(c.text)} onChange={(e) => tick(c.text, e.target.checked)} className="h-5 w-5 shrink-0 accent-primary" />
                <span className={`min-w-0 flex-1 truncate text-[15px] ${c.text === "" ? "italic text-muted" : "text-text"}`}>{nameOf(c.text)}</span>
                <span className="shrink-0 text-[14px] text-muted">{c.count.toLocaleString("en-IN")}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-end gap-2 pt-1">
        <button type="button" className={SMALL} onClick={onClose}>
          {sw.cancel}
        </button>
        <button
          type="button"
          disabled={!anyTicked}
          onClick={apply}
          className="inline-flex min-h-[40px] items-center rounded-md bg-primary px-4 text-[15px] font-medium text-on-primary hover:bg-primary-hover focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 cursor-pointer disabled:cursor-default disabled:opacity-50"
        >
          {sw.filterApply}
        </button>
      </div>
    </div>
  );
}
