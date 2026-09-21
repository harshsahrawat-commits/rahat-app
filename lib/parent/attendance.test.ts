import { describe, expect, it } from "vitest";
import { collapseToDays, pickYear, yearsIn } from "./attendance";

describe("collapseToDays", () => {
  it("passes a single row per day through, newest first", () => {
    expect(
      collapseToDays([
        { day: "2026-09-01", status: "present" },
        { day: "2026-09-03", status: "absent" },
        { day: "2026-09-02", status: "present" },
      ]),
    ).toEqual([
      { day: "2026-09-03", status: "absent" },
      { day: "2026-09-02", status: "present" },
      { day: "2026-09-01", status: "present" },
    ]);
  });

  it("counts a day as present when any class marked the child present", () => {
    expect(
      collapseToDays([
        { day: "2026-09-01", status: "absent" },
        { day: "2026-09-01", status: "present" },
      ]),
    ).toEqual([{ day: "2026-09-01", status: "present" }]);
  });

  it("does not depend on the order the classes arrive in", () => {
    expect(
      collapseToDays([
        { day: "2026-09-01", status: "present" },
        { day: "2026-09-01", status: "absent" },
      ]),
    ).toEqual([{ day: "2026-09-01", status: "present" }]);
  });

  it("shows a leave over a plain absence, and medical over approved", () => {
    expect(
      collapseToDays([
        { day: "2026-09-01", status: "absent" },
        { day: "2026-09-01", status: "approved_leave" },
        { day: "2026-09-02", status: "approved_leave" },
        { day: "2026-09-02", status: "medical_leave" },
      ]),
    ).toEqual([
      { day: "2026-09-02", status: "medical_leave" },
      { day: "2026-09-01", status: "approved_leave" },
    ]);
  });

  it("drops a status it does not know rather than mislabel the day", () => {
    expect(
      collapseToDays([
        { day: "2026-09-01", status: "half_day" },
        { day: "2026-09-02", status: null },
        { day: "2026-09-03", status: "present" },
      ]),
    ).toEqual([{ day: "2026-09-03", status: "present" }]);
  });

  it("returns an empty list for no rows", () => {
    expect(collapseToDays([])).toEqual([]);
  });
});

describe("yearsIn", () => {
  it("lists each academic year once, newest first", () => {
    expect(
      yearsIn([
        { academic_year: "2025-26" },
        { academic_year: "2026-27" },
        { academic_year: "2025-26" },
        { academic_year: null },
      ]),
    ).toEqual(["2026-27", "2025-26"]);
  });
});

describe("pickYear", () => {
  it("honours a year the child has", () => {
    expect(pickYear(["2026-27", "2025-26"], "2025-26")).toBe("2025-26");
  });

  it("falls back to the newest year for an unknown or missing one", () => {
    expect(pickYear(["2026-27", "2025-26"], "1999-00")).toBe("2026-27");
    expect(pickYear(["2026-27", "2025-26"], null)).toBe("2026-27");
  });

  it("is null when the child has no attendance at all", () => {
    expect(pickYear([], "2026-27")).toBeNull();
  });
});
