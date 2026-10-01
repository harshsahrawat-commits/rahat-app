import { describe, it, expect } from "vitest";
import {
  formatDate,
  isValidISODate,
  istToday,
} from "./dates";

describe("istToday", () => {
  it("reads the date in IST, not UTC, across the midnight boundary", () => {
    // 20:00 UTC on Mar 31 is already 01:30 IST on Apr 1 (UTC+5:30).
    expect(istToday(new Date("2026-03-31T20:00:00Z"))).toEqual({
      year: 2026,
      month: 4,
      day: 1,
    });
    // 18:00 UTC on Mar 31 is 23:30 IST on Mar 31 — still the previous day.
    expect(istToday(new Date("2026-03-31T18:00:00Z"))).toEqual({
      year: 2026,
      month: 3,
      day: 31,
    });
  });
});

describe("isValidISODate", () => {
  it("accepts well-formed real dates", () => {
    expect(isValidISODate("2026-04-29")).toBe(true);
    expect(isValidISODate("2026-12-31")).toBe(true);
    expect(isValidISODate("2024-02-29")).toBe(true); // leap year
  });

  it("rejects malformed strings", () => {
    expect(isValidISODate("2026-4-29")).toBe(false);
    expect(isValidISODate("29-04-2026")).toBe(false);
    expect(isValidISODate("2026/04/29")).toBe(false);
    expect(isValidISODate("not a date")).toBe(false);
    expect(isValidISODate("")).toBe(false);
  });

  it("rejects impossible dates that JavaScript silently rolls over", () => {
    // new Date("2026-02-30") in V8 produces March 2 — we catch the rollover
    // by re-formatting the parsed date and comparing back to the input.
    expect(isValidISODate("2026-02-30")).toBe(false);
    expect(isValidISODate("2026-13-01")).toBe(false);
    expect(isValidISODate("2025-02-29")).toBe(false); // not a leap year
  });
});

describe("formatDate", () => {
  it("formats a valid ISO date with a short month", () => {
    expect(formatDate("2026-01-05")).toBe("5 Jan 2026");
    // en-IN abbreviates September as "Sept" (the ICU/CLDR short form).
    expect(formatDate("2026-09-30")).toBe("30 Sept 2026");
  });

  it("is timezone-stable — formats in UTC regardless of the runtime clock", () => {
    // The output is pinned by timeZone:"UTC" in the formatter, so it holds on
    // a UTC server and on a developer's machine west of UTC alike. A naive
    // `new Date(iso).toLocaleDateString()` would render the prior day there.
    expect(formatDate("2026-05-12")).toBe("12 May 2026");
  });

  it("returns an em dash for null or empty input", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("")).toBe("—");
  });

  it("returns the raw string when the input is not a YYYY-MM-DD value", () => {
    expect(formatDate("not a date")).toBe("not a date");
    expect(formatDate("2026/01/05")).toBe("2026/01/05");
  });

  it("returns the raw string for a format-valid but impossible date (no silent rollover)", () => {
    // Date.UTC would roll these over (Feb 30 → 2 Mar, month 13 → next Jan);
    // formatDate must return them unchanged rather than display a different day.
    expect(formatDate("2026-02-30")).toBe("2026-02-30");
    expect(formatDate("2026-13-01")).toBe("2026-13-01");
    expect(formatDate("2026-04-31")).toBe("2026-04-31");
  });
});
