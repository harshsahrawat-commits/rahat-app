import { describe, expect, it } from "vitest";
import {
  countSheet,
  dueOn,
  followSheet,
  formatMarks,
  markValue,
  parseMark,
  percentOf,
  readyToPublish,
  sharedBefore,
  testState,
} from "./sheet";

describe("the day a test's marks are due", () => {
  it("is the date the principal gave, or a week after the test (the owner, 29 October 2026)", () => {
    expect(dueOn({ marksDueOn: "2026-11-20", conductedOn: "2026-11-12" })).toBe("2026-11-20");
    expect(dueOn({ marksDueOn: null, conductedOn: "2026-11-12" })).toBe("2026-11-19");
    expect(dueOn({ marksDueOn: null, conductedOn: "2026-12-28" })).toBe("2027-01-04");
    expect(dueOn({ marksDueOn: null, conductedOn: null })).toBeNull();
  });

  it("follows the calendar once there is one: the exam week's date, or the next school day (the owner's answer 4a)", () => {
    const calendar = {
      examDue: (day: string) => (day >= "2026-09-14" && day <= "2026-09-25" ? "2026-10-10" : null),
      // Diwali break, 6 to 10 November: the next school day is the 11th.
      nextSchoolDay: (day: string) => (day >= "2026-11-06" && day <= "2026-11-10" ? "2026-11-11" : day),
    };
    expect(dueOn({ marksDueOn: null, conductedOn: "2026-09-16" }, calendar)).toBe("2026-10-10");
    expect(dueOn({ marksDueOn: null, conductedOn: "2026-10-31" }, calendar)).toBe("2026-11-11");
    expect(dueOn({ marksDueOn: null, conductedOn: "2026-11-12" }, calendar)).toBe("2026-11-19");
    expect(dueOn({ marksDueOn: "2026-09-30", conductedOn: "2026-09-16" }, calendar)).toBe("2026-09-30");
  });
});

describe("a mark as typed", () => {
  it("is a number from 0 to the maximum, with at most two decimals; empty clears it", () => {
    expect(parseMark("21", 25)).toEqual({ ok: true, value: 21 });
    expect(parseMark(" 21.5 ", 25)).toEqual({ ok: true, value: 21.5 });
    expect(parseMark("0", 25)).toEqual({ ok: true, value: 0 });
    expect(parseMark("25", 25)).toEqual({ ok: true, value: 25 });
    expect(parseMark("12.25", 25)).toEqual({ ok: true, value: 12.25 });
    expect(parseMark("", 25)).toEqual({ ok: true, value: null });
    expect(parseMark("  ", 25)).toEqual({ ok: true, value: null });
  });

  it("refuses words, negatives, more than the maximum and a third decimal, each with its reason", () => {
    expect(parseMark("AB", 25)).toEqual({ ok: false, why: "not_a_number" });
    expect(parseMark("2 1", 25)).toEqual({ ok: false, why: "not_a_number" });
    expect(parseMark("1e2", 25)).toEqual({ ok: false, why: "not_a_number" });
    expect(parseMark("-1", 25)).toEqual({ ok: false, why: "negative" });
    expect(parseMark("25.5", 25)).toEqual({ ok: false, why: "over_max" });
    expect(parseMark("12.125", 25)).toEqual({ ok: false, why: "too_precise" });
  });
});

describe("marks on screen", () => {
  it("are written as a person writes them", () => {
    expect(formatMarks(21)).toBe("21");
    expect(formatMarks(21.5)).toBe("21.5");
    expect(formatMarks(12.25)).toBe("12.25");
    expect(formatMarks(17.80000001)).toBe("17.8");
  });

  it("become a whole percentage for the parent's chart", () => {
    expect(percentOf(21, 25)).toBe(84);
    expect(percentOf(2, 3)).toBe(67);
    expect(percentOf(0, 0)).toBe(0);
  });
});

describe("the sheet", () => {
  it("reads each row of the database as a mark, absent or nothing", () => {
    expect(markValue({ status: "submitted", obtained_marks: 12 })).toEqual({ kind: "marks", value: 12 });
    expect(markValue({ status: "absent", obtained_marks: null })).toEqual({ kind: "absent" });
    expect(markValue({ status: "submitted", obtained_marks: null })).toEqual({ kind: "none" });
    expect(markValue(undefined)).toEqual({ kind: "none" });
  });

  it("is ready to publish once every child has a mark or absent, and not when it has no children", () => {
    const counts = countSheet([{ kind: "marks", value: 3 }, { kind: "absent" }, { kind: "none" }]);
    expect(counts).toEqual({ marked: 1, absent: 1, missing: 1, total: 3 });
    expect(readyToPublish(counts)).toBe(false);
    expect(readyToPublish(countSheet([{ kind: "marks", value: 3 }, { kind: "absent" }]))).toBe(true);
    expect(readyToPublish(countSheet([]))).toBe(false);
  });

  it("keeps the children whose marks someone else enters out of its counts, and says how many they are (#1672)", () => {
    expect(countSheet([{ kind: "marks", value: 3 }, { kind: "none" }], 2)).toEqual({ marked: 1, absent: 0, missing: 1, total: 2, elsewhere: 2 });
    // With none, the counts are as they always were.
    expect(countSheet([{ kind: "none" }], 0)).toEqual({ marked: 0, absent: 0, missing: 1, total: 1 });
  });
});

describe("the question before Publish while the teacher keeps typing (part 55's review of #1740)", () => {
  it("asks about 3 blank children, then 2 once Aarav's mark is typed, and stays open with none left when the last blank gets a mark (#1757)", () => {
    const asked = { action: "publish", blanks: 3, seen: 3 };
    const two = followSheet(asked, 2);
    expect(two).toEqual({ action: "publish", blanks: 2, seen: 2 });
    expect(followSheet(two, 1)).toEqual({ action: "publish", blanks: 1, seen: 1 });
    expect(followSheet(followSheet(two, 1), 0)).toEqual({ action: "publish", blanks: 0, seen: 0 });
  });

  it("keeps the database's number while the sheet's own count has not moved, and follows the sheet once it does", () => {
    // The page counted 1 blank; Publish found 2 in the database and asks about those.
    const fromDatabase = { action: "publish_and_share", blanks: 2, seen: 1 };
    expect(followSheet(fromDatabase, 1)).toBe(fromDatabase);
    expect(followSheet(fromDatabase, 2)).toEqual({ action: "publish_and_share", blanks: 2, seen: 2 });
    expect(followSheet(fromDatabase, 0)).toEqual({ action: "publish_and_share", blanks: 0, seen: 0 });
  });

  it("does nothing while no question is open", () => {
    expect(followSheet(null, 4)).toBeNull();
  });
});

describe("where a test stands", () => {
  it("is being worked on, published, or shared with parents", () => {
    expect(testState({ publishedAt: null, sharedAt: null })).toBe("working");
    expect(testState({ publishedAt: "2026-11-12T10:00:00Z", sharedAt: null })).toBe("published");
    expect(testState({ publishedAt: "2026-11-12T10:00:00Z", sharedAt: "2026-11-12T11:00:00Z" })).toBe("shared");
  });

  it("remembers whether parents saw it before, so a correction offers \"Publish and share again\"", () => {
    expect(sharedBefore(["published"])).toBe(false);
    expect(sharedBefore(["published", "shared", "unshared", "unpublished"])).toBe(true);
  });
});
