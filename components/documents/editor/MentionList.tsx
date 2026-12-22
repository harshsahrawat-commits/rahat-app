"use client";

/**
 * The list of colleagues that opens under an "@" typed in a Rahat document
 * (audit F-272; lib/documents/editor/mention.ts). It floats just under the
 * "@", or above it when the screen ends first, drawn outside the A4 page so
 * the page's zoom does not shrink it. A name is picked with a click, or with
 * the arrows and Enter or Tab while the cursor stays in the page; the
 * editor's keys reach the list through MentionWatch.
 */

import { createPortal } from "react-dom";
import type { MentionPerson } from "@/lib/documents/editor/mention";

/** One row's height and the list's padding, to place the list above the "@" when the screen ends below it. */
const ROW_PX = 44;
const LIST_WIDTH_PX = 300;

export default function MentionList({
  id,
  label,
  people,
  active,
  where,
  onPick,
  onHover,
}: {
  id: string;
  label: string;
  people: MentionPerson[];
  active: number;
  /** The "@" on the screen: its left edge and its line's top and bottom. */
  where: { left: number; top: number; bottom: number };
  onPick: (person: MentionPerson) => void;
  onHover: (index: number) => void;
}) {
  if (typeof document === "undefined" || people.length === 0) return null;
  const height = people.length * ROW_PX + 10;
  const below = where.bottom + 4;
  const top = below + height > window.innerHeight && where.top - height - 4 > 0 ? where.top - height - 4 : below;
  const left = Math.max(8, Math.min(where.left, window.innerWidth - LIST_WIDTH_PX - 8));
  return createPortal(
    <ul
      id={id}
      role="listbox"
      aria-label={label}
      style={{ position: "fixed", top, left, width: LIST_WIDTH_PX }}
      className="z-50 flex flex-col rounded-md border border-border bg-bg p-1 text-text shadow-[0_12px_32px_rgba(42,21,24,0.14)]"
    >
      {people.map((person, i) => (
        <li
          key={person.userId}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === active}
          // Picked on mouse-down, before the page loses the cursor.
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(person);
          }}
          onMouseEnter={() => onHover(i)}
          className={`flex min-h-[44px] cursor-pointer items-center rounded-md px-3 text-[15px] [overflow-wrap:anywhere] ${i === active ? "bg-primary-tint" : ""}`}
        >
          {person.name}
        </li>
      ))}
    </ul>,
    document.body,
  );
}
