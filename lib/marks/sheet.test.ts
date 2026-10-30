import { describe, expect, it } from "vitest";
import {
  countSheet,
  dueOn,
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
