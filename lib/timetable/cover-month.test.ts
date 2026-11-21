import { describe, expect, it } from "vitest";
import { coverMonth, nextMonth } from "./cover-month";

// The principal's "Substitutions this month" (the owner's decision 8a): a count per
// teacher, the most first. Today is Tuesday 17 November 2026.

const TODAY = "2026-11-17";
const NAMES = new Map([
  ["rao", "Ms Rao"],
  ["mehta", "Mr Mehta"],
  ["das", "Mr Das"],
]);

describe("coverMonth", () => {
  it("counts each teacher's covers, how many they taught, and how many are still to come, the most first", () => {
    const got = coverMonth(
      "2026-11-01",
      [
        { staffId: "rao", onDate: "2026-11-03", kind: "substitute" },
        { staffId: "mehta", onDate: "2026-11-05", kind: "supervision" },
        { staffId: "rao", onDate: "2026-11-17", kind: "supervision" },
        { staffId: "rao", onDate: "2026-11-20", kind: "substitute" },
        { staffId: "das", onDate: "2026-11-24", kind: "substitute" },
      ],
      TODAY,
      NAMES,
    );
    expect(got).toEqual({
      month: "2026-11-01",
      covers: 5,
      ahead: 2,
      teachers: [
        { staffId: "rao", name: "Ms Rao", covers: 3, substitute: 2, ahead: 1 },
        // One each: by name.
        { staffId: "das", name: "Mr Das", covers: 1, substitute: 1, ahead: 1 },
        { staffId: "mehta", name: "Mr Mehta", covers: 1, substitute: 0, ahead: 0 },
      ],
    });
  });

  it("is empty for a month with no covers, and keeps someone whose name could not be read, after the named with as many", () => {
    expect(coverMonth("2026-10-01", [], TODAY, NAMES)).toEqual({ month: "2026-10-01", covers: 0, ahead: 0, teachers: [] });
    const got = coverMonth(
      "2026-11-01",
      [
        { staffId: "gone", onDate: "2026-11-02", kind: "supervision" },
        { staffId: "rao", onDate: "2026-11-03", kind: "supervision" },
      ],
      TODAY,
      NAMES,
    );
    expect(got.teachers.map((t) => [t.staffId, t.name])).toEqual([
      ["rao", "Ms Rao"],
      ["gone", ""],
    ]);
  });
});

describe("nextMonth", () => {
  it("steps a month on, across the year", () => {
    expect(nextMonth("2026-11-01")).toBe("2026-12-01");
    expect(nextMonth("2026-12-01")).toBe("2027-01-01");
  });
});
