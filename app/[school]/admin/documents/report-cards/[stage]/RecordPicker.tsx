"use client";

/**
 * Put a record here, in the editor's toolbar on a stage's report card page
 * (the documents' core, pull request 7, part 2). The toolbar stays at the top
 * of the screen as the page scrolls, so the records are in reach wherever the
 * admin is working on the card: the button opens Rahat's records, by group,
 * in a sheet under the toolbar, and choosing one puts its chip where the
 * cursor is (lib/documents/fields.ts).
 *
 * The records were in the panel beside the page until the Mac check of 2
 * November 2026: on a 1440-pixel laptop that panel sits above the page, out of
 * reach of a cursor low on the card.
 */

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Tag } from "lucide-react";
import { FIELD_GROUPS, FIELDS } from "@/lib/documents/fields";
import { documentsCopy } from "../../copy";

const GROUPS = FIELD_GROUPS.map((g) => ({ group: g, fields: FIELDS.filter((f) => f.group === g) }));

type PickerWords = Pick<ReturnType<typeof documentsCopy>["cards"], "records" | "recordsHint" | "recordsRepeat" | "groups">;

/** `words`: the card's by default, or one of the school's documents'. */
export default function RecordPicker({ onPick, words = documentsCopy().cards }: { onPick: (field: { key: string; label: string }) => void; words?: PickerWords }) {
  const [open, setOpen] = useState(false);
  const own = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const sheet = useId();

  // A click anywhere else, or Escape, closes the sheet.
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (own.current && !own.current.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    // Not positioned itself, so the sheet lies under the whole toolbar, which is.
    <span ref={own}>
      <button
        ref={button}
        type="button"
        // The editor keeps its cursor while the records are chosen.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={sheet}
        className={`inline-flex items-center gap-1 rounded-md px-1.5 min-h-[44px] text-[15px] text-text transition-colors duration-150 cursor-pointer hover:bg-text/6 active:bg-text/12 ${
          open ? "bg-primary-tint font-medium" : ""
        }`}
      >
        <span aria-hidden="true" className="inline-flex">
          <Tag size={20} strokeWidth={2} />
        </span>
        {words.records}
        <span aria-hidden="true" className="inline-flex">
          <ChevronDown size={16} strokeWidth={2} />
        </span>
      </button>
      {open ? (
        <div
          id={sheet}
          role="group"
          aria-label={words.records}
          className="absolute inset-x-2 top-full z-20 mt-1 max-h-[60vh] overflow-y-auto rounded-md border border-edge bg-bg p-4 shadow-[0_12px_32px_rgba(42,21,24,0.14)]"
        >
          <p className="max-w-[72ch] text-[15px] leading-[1.5] text-muted">{words.recordsHint}</p>
          <p className="mt-1 max-w-[72ch] text-[15px] leading-[1.5] text-muted">{words.recordsRepeat}</p>
          <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-6 gap-y-4">
            {GROUPS.map(({ group, fields }) => (
              <div key={group}>
                <h3 className="text-[14px] font-semibold text-text">{words.groups[group]}</h3>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {fields.map((f) => (
                    <li key={f.key}>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          onPick({ key: f.key, label: f.label });
                          setOpen(false);
                        }}
                        className="rahat-field-pick inline-flex min-h-[36px] items-center rounded-full border border-edge bg-surface px-3 text-[14px] text-text hover:border-muted cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        {f.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </span>
  );
}
