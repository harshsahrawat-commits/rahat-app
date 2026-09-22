import { describe, expect, it, vi } from "vitest";
import { dayInWords, dayWithWeekday, rangeInWords, rangesOverlap } from "./dates";

describe("dates in words", () => {
  it("writes a day as an Indian school does, day first", () => {
    expect(dayInWords("2026-04-01")).toBe("1 April 2026");
    expect(dayWithWeekday("2026-04-01")).toBe("Wednesday, 1 April 2026");
  });

  it("refuses anything that is not a real calendar day", () => {
    expect(dayInWords("2026-02-30")).toBeNull();
    expect(dayInWords("01/04/2026")).toBeNull();
    expect(dayWithWeekday("")).toBeNull();
  });

  it("writes a range, dropping the first year when both days share it", () => {
    expect(rangeInWords("2026-04-01", "2027-03-31")).toBe("1 April 2026 to 31 March 2027");
    expect(rangeInWords("2026-04-01", "2026-09-30")).toBe("1 April to 30 September 2026");
  });

  it("never moves a day, whatever the machine's time zone", async () => {
    // The formatter reads days in UTC, so a day stored as 2026-03-31 stays 31
    // March even on a machine set behind it, where a plain local reading of
    // midnight UTC would show the 30th.
    const previous = process.env.TZ;
    process.env.TZ = "America/New_York";
    vi.resetModules();
    const west = await import("./dates");
    expect(west.dayInWords("2026-03-31")).toBe("31 March 2026");
    expect(west.dayWithWeekday("2026-03-31")).toBe("Tuesday, 31 March 2026");
    process.env.TZ = previous;
    vi.resetModules();
  });
});

describe("rangesOverlap (inclusive, like the database's daterange '[]')", () => {
  const a = { startsOn: "2026-04-01", endsOn: "2027-03-31" };
  it("sees a shared day as an overlap", () => {
    expect(rangesOverlap(a, { startsOn: "2027-03-31", endsOn: "2028-03-30" })).toBe(true);
    expect(rangesOverlap(a, { startsOn: "2026-06-01", endsOn: "2026-06-30" })).toBe(true);
  });
  it("lets back-to-back ranges be", () => {
    expect(rangesOverlap(a, { startsOn: "2027-04-01", endsOn: "2028-03-31" })).toBe(false);
    expect(rangesOverlap(a, { startsOn: "2025-04-01", endsOn: "2026-03-31" })).toBe(false);
  });
});
