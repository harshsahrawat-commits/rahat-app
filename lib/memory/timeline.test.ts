import { describe, expect, it } from "vitest";
import { timelineLines, type TimelineEvent } from "./timeline";

/** "What changed" on a child's page: the database's events in a teacher's words. */

const ev = (happened_on: string, what: string, detail: string | null, ref_id: string | null = null): TimelineEvent => ({
  happened_on,
  at: null,
  what,
  detail,
  ref_id,
});

describe("timelineLines", () => {
  it("reads a move between Sections as one line, with the Class teacher who starts that day", () => {
    const lines = timelineLines([
      ev("2026-09-03", "class_teacher", "Ritu Sharma", "ra-2"),
      ev("2026-09-03", "left_section", "8-D", "sec-d"),
      ev("2026-09-03", "placed", "8-B", "sec-b"),
    ]);
    expect(lines.map((l) => [l.when, l.what])).toEqual([["Thursday, 3 September 2026", "Moved from 8-D to 8-B. Class teacher: Ritu Sharma"]]);
  });

  it("writes each other kind of event in words, newest first as the database gives them", () => {
    const lines = timelineLines([
      ev("2026-10-29", "note_on_record", "Ritu Sharma", "chain-1"),
      ev("2026-10-14", "remarks_shared", "3"),
      ev("2026-10-13", "remarks_shared", "1"),
      ev("2026-07-01", "class_teacher", "Sunita Rao", "ra-1"),
      ev("2026-04-01", "placed", "8-D", "sec-d"),
      ev("2019-04-08", "admitted", "Class 1", "adm-1"),
      ev("2027-03-31", "left", "Moved to another city", "adm-1"),
    ]);
    expect(lines.map((l) => l.what)).toEqual([
      "Ritu Sharma put a note on the record",
      "3 remarks shared with the family",
      "A remark shared with the family",
      "Class teacher: Sunita Rao",
      "Placed in 8-D",
      "Admitted to Class 1",
      "Left the school: Moved to another city",
    ]);
  });

  it("says the leaving first when one admission begins and ends on the same day (#898)", () => {
    // An admission taken back as entered in error on the day it was made, as the database orders the day.
    const takenBack = timelineLines([ev("2026-11-21", "admitted", "Class IV", "adm-1"), ev("2026-11-21", "left", "Entered in error", "adm-1")]);
    expect(takenBack.map((l) => l.what)).toEqual(["Left the school: Entered in error", "Admitted to Class IV"]);
    expect(new Set(takenBack.map((l) => l.key)).size).toBe(2);
    // A child who left on the admission day with a place: the leaving is still that day's newest line.
    const sameDay = timelineLines([
      ev("2026-04-01", "admitted", "Class 1", "adm-1"),
      ev("2026-04-01", "class_teacher", "Sunita Rao", "ra-1"),
      ev("2026-04-01", "left", "Moved to another city", "adm-1"),
      ev("2026-04-01", "placed", "1-A", "sec-a"),
    ]);
    expect(sameDay.map((l) => l.what)).toEqual([
      "Left the school: Moved to another city",
      "Placed in 1-A. Class teacher: Sunita Rao",
      "Admitted to Class 1",
    ]);
    // Left and admitted again on one day are two admissions: the new admission stays on top.
    const back = timelineLines([ev("2026-06-01", "admitted", "Class 2", "adm-2"), ev("2026-06-01", "left", "Moved to another city", "adm-1")]);
    expect(back.map((l) => l.what)).toEqual(["Admitted to Class 2", "Left the school: Moved to another city"]);
  });

  it("leaves out what it has no words for, and gives every line its own key", () => {
    const lines = timelineLines([
      ev("2026-10-20", "something_new", "x"),
      ev("2026-10-20", "note_on_record", null, "c1"),
      ev("2026-10-20", "note_on_record", null, "c1"),
    ]);
    expect(lines.map((l) => l.what)).toEqual(["A note was put on the record", "A note was put on the record"]);
    expect(new Set(lines.map((l) => l.key)).size).toBe(2);
  });

  it("says Rahat filled in Aarav's admission day, and Kabir's admission with no Class when Rahat filled the Class in, as First admission does (#2030)", () => {
    // The database leaves out a Class Rahat filled in (detail null) and marks a day it filled in (day_filled_in).
    const lines = timelineLines([
      { ...ev("2027-04-01", "admitted", null, "adm-aarav"), day_filled_in: true },
      { ...ev("2026-04-01", "admitted", "Class IV", "adm-riya"), day_filled_in: true },
      { ...ev("2019-04-10", "admitted", null, "adm-kabir"), day_filled_in: false },
      { ...ev("2019-04-04", "admitted", "Class I", "adm-ishaan"), day_filled_in: false },
    ]);
    expect(lines.map((l) => l.what)).toEqual([
      "Admitted (day filled in by Rahat)",
      "Admitted to Class IV (day filled in by Rahat)",
      "Admitted",
      "Admitted to Class I",
    ]);
    // A day Rahat filled in, taken back as entered in error the same day, still says the leaving first.
    const takenBack = timelineLines([
      { ...ev("2027-04-01", "admitted", null, "adm-1"), day_filled_in: true },
      { ...ev("2027-04-01", "left", "Entered in error", "adm-1"), day_filled_in: false },
    ]);
    expect(takenBack.map((l) => l.what)).toEqual(["Left the school: Entered in error", "Admitted (day filled in by Rahat)"]);
  });

  it("keeps two places starting on one day as separate lines", () => {
    const lines = timelineLines([ev("2026-04-01", "placed", "8-B", "a"), ev("2026-04-01", "placed", "8-C", "b")]);
    expect(lines.map((l) => l.what)).toEqual(["Placed in 8-B", "Placed in 8-C"]);
  });
});
