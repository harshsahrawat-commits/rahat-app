/**
 * My memory on the parent side (the memory plan, pull request 5; decision 5:
 * parents keep notes and preferences, private to them): the parent's own
 * diary at one school, as GET /api/parent/memory answers it, put into the
 * lists the page shows. Notes newest first, each saying which child it is
 * about; what is no longer true kept apart; and the preferences, under
 * "What I prefer". A parent's diary holds no promises and nothing on the
 * record: those are the staff side's.
 *
 * Kept out of the page so a test can read it: vitest here cannot render a
 * component.
 */

import type { DiaryRow } from "@/components/memory/my-memory";
import { noteView, type NoteView } from "@/components/memory/note-views";
import { PARENT_COPY } from "./copy";

const COPY = PARENT_COPY.memory;

export type ParentNote = {
  view: NoteView;
  /** Which child it is about: "Riya Sharma", or "Not about a child". */
  heading: string;
  childId: string | null;
};

function parentNote(row: DiaryRow): ParentNote {
  const heading = row.child_masked ? COPY.noLongerLinked : row.student_id && row.child_name ? row.child_name : COPY.notAboutChild;
  return {
    view: noteView({ ...row, on_record: false, mine: true, writer_name: null }),
    heading,
    childId: row.child_masked ? null : row.student_id,
  };
}

export type ParentMemory = {
  notes: ParentNote[];
  notesClosed: ParentNote[];
  preferences: ParentNote[];
  preferencesClosed: ParentNote[];
};

/** The parent's diary at a school in the lists the page shows, each newest first as the endpoint sends it. */
export function parentMemory(rows: readonly DiaryRow[]): ParentMemory {
  const all = rows.map(parentNote);
  const notes = all.filter((n) => n.view.kind !== "preference");
  const preferences = all.filter((n) => n.view.kind === "preference");
  return {
    notes: notes.filter((n) => !n.view.closed),
    notesClosed: notes.filter((n) => n.view.closed),
    preferences: preferences.filter((n) => !n.view.closed),
    preferencesClosed: preferences.filter((n) => n.view.closed),
  };
}
