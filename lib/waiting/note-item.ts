/**
 * A colleague's new note on a child's record, as an item of "For your
 * information" (./information.ts): "Ritu Sharma added a note about Priya
 * Singh", for the child's Class teacher and the teachers who teach the child,
 * opening the notes on the child's page (lib/memory/new-notes.ts; the memory
 * plan, Q3, option (a), the owner, 30 October 2026). It stays 30 days from
 * the note's first version, or until the person clears it.
 *
 * Pure: no Supabase, no React.
 */

import type { NewNoteAbout } from "@/lib/memory/new-notes";
import type { InfoItem } from "./information";

export const NOTE_ITEM_COPY = {
  what: (writer: string, child: string) => `${writer} added a note about ${child}`,
  forTheRecord: "For the record",
  yourClass: "Your class",
  action: "Read the note",
} as const;

/** The key a note keeps in cleared_items: the note's chain, so a correction is the news already cleared. */
export const noteItemKey = (chainId: string) => `record-note:${chainId}`;

/** The item for one new note, opening the notes on the child's page. */
export function noteItem(slug: string, note: NewNoteAbout): InfoItem {
  return {
    key: noteItemKey(note.chainId),
    what: NOTE_ITEM_COPY.what(note.writerName, note.childName),
    detail: [NOTE_ITEM_COPY.forTheRecord, note.yourClass ? NOTE_ITEM_COPY.yourClass : null, note.sectionLabel || null]
      .filter(Boolean)
      .join(" · "),
    arrivedAt: note.notedAt,
    href: `/${slug}/students/${note.studentId}#notes`,
    action: NOTE_ITEM_COPY.action,
  };
}
