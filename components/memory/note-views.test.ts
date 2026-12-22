import { describe, expect, it } from "vitest";
import { NOTES_COPY } from "./copy";
import { noteView, splitNotes, type NoteRow } from "./note-views";

/** A note as its reader sees it: who and when in words, the promise, and the lists it falls into. */

const row = (extra: Partial<NoteRow> = {}): NoteRow => ({
  entry_id: "e1",
  on_record: false,
  mine: true,
  kind: "note",
  body: "Mother asks for calls after 6 pm.",
  about_on: "2026-10-28",
  until_on: null,
  due_on: null,
  done_at: null,
  // 28 October in India (UTC+5:30), though still the 27th in UTC.
  noted_at: "2026-10-27T20:00:00Z",
  corrected: false,
  writer_name: null,
  ...extra,
});

describe("noteView", () => {
  it("dates a private note by India's day, and names the day it is about only when that differs", () => {
    expect(noteView(row()).meta).toBe("Noted Wednesday, 28 October 2026.");
    expect(noteView(row({ about_on: "2026-10-26" })).meta).toBe("Noted Wednesday, 28 October 2026, about Monday, 26 October 2026.");
    expect(noteView(row({ corrected: true })).meta).toBe("Corrected Wednesday, 28 October 2026.");
  });

  it("names a note on record's writer, and says from when a note is no longer true", () => {
    const v = noteView(row({ on_record: true, writer_name: "Ritu Sharma", until_on: "2026-11-01" }));
    expect(v.meta).toBe("Ritu Sharma, noted Wednesday, 28 October 2026. No longer true from Sunday, 1 November 2026.");
    expect(v.closed).toBe(true);
    expect(noteView(row({ on_record: true, mine: false })).meta).toBe("A colleague, noted Wednesday, 28 October 2026.");
  });

  it("shows a promise with its date, and done once done", () => {
    expect(noteView(row({ kind: "commitment", due_on: "2026-11-06" })).promise).toBe("Promise, by Friday, 6 November 2026");
    const done = noteView(row({ kind: "commitment", due_on: "2026-11-06", done_at: "2026-11-05T06:00:00Z" }));
    expect(done.promise).toBe("Promise, by Friday, 6 November 2026: done");
    expect(done.done).toBe(true);
    expect(noteView(row()).promise).toBeNull();
  });
});

describe("splitNotes", () => {
  it("puts notes on record and the reader's own apart, each with what is no longer true kept aside", () => {
    const parts = splitNotes([
      row({ entry_id: "a", on_record: true }),
      row({ entry_id: "b", on_record: true, until_on: "2026-10-30" }),
      row({ entry_id: "c" }),
      row({ entry_id: "d", until_on: "2026-10-30" }),
    ]);
    expect(parts.onRecord.map((n) => n.entryId)).toEqual(["a"]);
    expect(parts.onRecordClosed.map((n) => n.entryId)).toEqual(["b"]);
    expect(parts.yours.map((n) => n.entryId)).toEqual(["c"]);
    expect(parts.yoursClosed.map((n) => n.entryId)).toEqual(["d"]);
  });
});

// Harsh's rule of 8 December 2026: a button is one or two words. The note's own line still says from when it is no longer true.
describe("the buttons under a note, staff and parent side alike", () => {
  it("read Mark outdated on a note still true, and True again on one marked outdated", () => {
    expect(NOTES_COPY.close).toBe("Mark outdated");
    expect(NOTES_COPY.reopen).toBe("True again");
    expect(NOTES_COPY.showClosed(1)).toBe("Outdated (1)");
  });
});
