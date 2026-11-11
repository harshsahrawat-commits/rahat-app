/**
 * The notes about a child or an application, as their reader sees them
 * (the memory plan, pull request 6): the rows memory_about and
 * application_notes answer, put into words for NoteItem. My memory (pull
 * request 5) puts its rows into the same shape (components/memory/my-memory.ts).
 * Dates are in words ("Thursday, 29 October 2026"); the day a note was
 * written is India's day.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { dayWithWeekday } from "@/lib/school/dates";
import type { ToldAboutNote } from "@/lib/memory/tellings";
import { NOTES_COPY } from "./copy";

export type NoteView = {
  entryId: string;
  onRecord: boolean;
  mine: boolean;
  kind: string;
  body: string;
  aboutOn: string;
  dueOn: string | null;
  done: boolean;
  closed: boolean;
  /** The line under the words: who and when, already in words. */
  meta: string;
  /** "Promise, by Friday, 6 November 2026", or null. */
  promise: string | null;
};

/** What the child's family was told about a note, as the child's page reads it (lib/memory/tellings.ts, readToldAboutChild). */
export type NoteTold = ToldAboutNote;

/** The line under a note the family was told about, in words. */
export function toldLine(told: NoteTold): string {
  const on = day(todayInIndia(new Date(told.sentAt)));
  return told.byRahat ? NOTES_COPY.toldByRahat(told.sectionLabel, on) : NOTES_COPY.toldByWriter(told.sentByName ?? "A colleague", on);
}

/** The line once Rahat's send was marked "shouldn't have gone", in words; null until then. */
export function wrongLine(told: NoteTold): string | null {
  return told.wrongAt ? NOTES_COPY.toldWrong(day(todayInIndia(new Date(told.wrongAt)))) : null;
}

export type NoteRow = {
  entry_id: string;
  on_record: boolean;
  mine: boolean;
  kind: string;
  body: string;
  about_on: string;
  until_on: string | null;
  due_on: string | null;
  done_at: string | null;
  noted_at: string;
  corrected: boolean;
  writer_name: string | null;
};

const day = (iso: string) => dayWithWeekday(iso) ?? iso;

export function noteView(row: NoteRow): NoteView {
  const notedOn = todayInIndia(new Date(row.noted_at));
  const written = row.corrected ? NOTES_COPY.corrected(day(notedOn)) : NOTES_COPY.noted(day(notedOn));
  // A note on record names its writer; on the writer's own list (My memory,
  // which passes no name) it needs none.
  const writer = row.on_record ? (row.writer_name ?? (row.mine ? null : "A colleague")) : null;
  const parts = [writer ? NOTES_COPY.by_writer(writer, written.charAt(0).toLowerCase() + written.slice(1)) : written];
  if (row.about_on !== notedOn) parts[0] += `, ${NOTES_COPY.about(day(row.about_on))}`;
  if (row.until_on) parts.push(NOTES_COPY.closedFrom(day(row.until_on)));
  const promise =
    row.kind === "commitment" && row.due_on
      ? row.done_at
        ? NOTES_COPY.promiseDone(day(row.due_on))
        : NOTES_COPY.promise(day(row.due_on))
      : null;
  return {
    entryId: row.entry_id,
    onRecord: row.on_record,
    mine: row.mine,
    kind: row.kind,
    body: row.body,
    aboutOn: row.about_on,
    dueOn: row.due_on,
    done: row.done_at !== null,
    closed: row.until_on !== null,
    meta: `${parts.join(". ")}.`,
    promise,
  };
}

/** The notes split as the page shows them: on record and the reader's own, each with what is no longer true apart. */
export function splitNotes(rows: readonly NoteRow[]) {
  const views = rows.map(noteView);
  return {
    onRecord: views.filter((v) => v.onRecord && !v.closed),
    onRecordClosed: views.filter((v) => v.onRecord && v.closed),
    yours: views.filter((v) => !v.onRecord && !v.closed),
    yoursClosed: views.filter((v) => !v.onRecord && v.closed),
  };
}
