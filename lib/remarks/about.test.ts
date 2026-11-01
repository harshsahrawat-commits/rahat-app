import { describe, expect, it } from "vitest";
import type { NoteRow } from "@/components/memory/note-views";
import { ownNotes, resultsByYear, summariseAttendance, type AttendanceDay, type ResultRow } from "./about";

function row(over: Partial<ResultRow>): ResultRow {
  return {
    test_id: "t",
    test_name: "Unit Test 1",
    subject: "Hindi",
    conducted_on: "2026-07-10",
    max_marks: 25,
    obtained_marks: 18,
    status: "present",
    session_name: "2026-27",
    term_name: null,
    ...over,
  };
}

describe("resultsByYear", () => {
  it("keeps the database's newest year first, sorts subjects by name and each subject's tests oldest first", () => {
    const years = resultsByYear([
      row({ test_id: "a", test_name: "Half-Yearly", conducted_on: "2026-09-20" }),
      row({ test_id: "b", subject: "English", test_name: "Unit Test 1" }),
      row({ test_id: "c", conducted_on: "2026-07-10" }),
      row({ test_id: "d", session_name: "2025-26", conducted_on: "2025-11-02" }),
    ]);
    expect(years.map((y) => y.session)).toEqual(["2026-27", "2025-26"]);
    expect(years[0].subjects.map((s) => s.subject)).toEqual(["English", "Hindi"]);
    expect(years[0].subjects[1].tests.map((t) => t.id)).toEqual(["c", "a"]);
  });

  it("says absent rather than a mark, and reads numbers sent as text", () => {
    const [year] = resultsByYear([
      row({ status: "absent", obtained_marks: null }),
      row({ test_id: "x", max_marks: "80" as unknown as number, obtained_marks: "62.5" as unknown as number }),
    ]);
    const tests = year.subjects[0].tests;
    expect(tests.find((t) => t.id === "t")).toMatchObject({ absent: true, obtained: null });
    expect(tests.find((t) => t.id === "x")).toMatchObject({ absent: false, obtained: 62.5, maxMarks: 80 });
  });
});

describe("summariseAttendance", () => {
  const day = (d: string, status: AttendanceDay["status"]): AttendanceDay => ({ day: d, status });

  it("counts present, away and on leave", () => {
    const s = summariseAttendance([
      day("2026-07-01", "present"),
      day("2026-07-02", "absent"),
      day("2026-07-03", "approved_leave"),
      day("2026-07-04", "medical_leave"),
    ]);
    expect(s).toMatchObject({ present: 1, absent: 1, onLeave: 2, stretches: [] });
  });

  it("names three or more register days away in a row, across a weekend, newest first", () => {
    const s = summariseAttendance([
      // Friday, then Monday and Tuesday: no register on the weekend.
      day("2026-08-14", "absent"),
      day("2026-08-17", "absent"),
      day("2026-08-18", "absent"),
      day("2026-08-19", "present"),
      day("2026-09-01", "absent"),
      day("2026-09-02", "absent"),
      day("2026-09-03", "absent"),
      day("2026-09-04", "absent"),
    ]);
    expect(s.stretches).toEqual([
      { from: "2026-09-01", to: "2026-09-04", days: 4 },
      { from: "2026-08-14", to: "2026-08-18", days: 3 },
    ]);
  });

  it("does not name two days away, and leave breaks a stretch", () => {
    const s = summariseAttendance([
      day("2026-07-01", "absent"),
      day("2026-07-02", "absent"),
      day("2026-07-03", "medical_leave"),
      day("2026-07-06", "absent"),
      day("2026-07-07", "absent"),
    ]);
    expect(s.stretches).toEqual([]);
    expect(s.absent).toBe(4);
  });

  it("sorts the days itself", () => {
    const s = summariseAttendance([day("2026-07-03", "absent"), day("2026-07-01", "absent"), day("2026-07-02", "absent")]);
    expect(s.stretches).toEqual([{ from: "2026-07-01", to: "2026-07-03", days: 3 }]);
  });
});

describe("the teacher's own notes in the panel (the memory plan, Q4)", () => {
  function note(over: Partial<NoteRow>): NoteRow {
    return {
      entry_id: "n",
      on_record: false,
      mine: true,
      kind: "note",
      body: "Sits in front: weak eyesight.",
      about_on: "2026-10-29",
      until_on: null,
      due_on: null,
      done_at: null,
      noted_at: "2026-10-29T06:00:00Z",
      corrected: false,
      writer_name: null,
      ...over,
    };
  }

  it("keeps the teacher's own notes and promises that are still true, in the order given (newest first)", () => {
    const notes = ownNotes([
      note({ entry_id: "new", noted_at: "2026-10-30T06:00:00Z" }),
      note({ entry_id: "promise", kind: "commitment", due_on: "2026-11-06" }),
      note({ entry_id: "old", noted_at: "2026-10-01T06:00:00Z" }),
    ]);
    expect(notes.map((n) => n.entryId)).toEqual(["new", "promise", "old"]);
    expect(notes[1]!.promise).toMatch(/^Promise, by /);
  });

  it("leaves out the notes on the child's record, a colleague's or the teacher's own", () => {
    const notes = ownNotes([
      note({ entry_id: "colleague", on_record: true, mine: false, writer_name: "Ritu Sharma" }),
      note({ entry_id: "own-on-record", on_record: true, mine: true }),
      note({ entry_id: "diary" }),
    ]);
    expect(notes.map((n) => n.entryId)).toEqual(["diary"]);
  });

  it("leaves out what the teacher marked no longer true", () => {
    expect(ownNotes([note({ until_on: "2026-10-31" })])).toEqual([]);
  });
});
