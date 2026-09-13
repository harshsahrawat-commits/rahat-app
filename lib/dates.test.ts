import { describe, it, expect } from "vitest";
import {
  currentAcademicYear,
  formatDate,
  isValidISODate,
  istToday,
  validateAcademicYear,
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

describe("currentAcademicYear", () => {
  it("returns 2026-27 in April (start of new academic year)", () => {
    // Indian academic year starts April 1.
    expect(currentAcademicYear(new Date("2026-04-01"))).toBe("2026-27");
    expect(currentAcademicYear(new Date("2026-04-29"))).toBe("2026-27");
  });

  it("returns 2026-27 anywhere from April 2026 to March 2027", () => {
    expect(currentAcademicYear(new Date("2026-12-15"))).toBe("2026-27");
    expect(currentAcademicYear(new Date("2027-01-01"))).toBe("2026-27");
    expect(currentAcademicYear(new Date("2027-03-31"))).toBe("2026-27");
  });

  it("rolls to the next year on April 1", () => {
    expect(currentAcademicYear(new Date("2027-03-31"))).toBe("2026-27");
    expect(currentAcademicYear(new Date("2027-04-01"))).toBe("2027-28");
  });

  it("zero-pads the last two digits when the new year starts with 0", () => {
    // 1999-04 → year is 1999-00. Critical edge case for the millennium roll.
    expect(currentAcademicYear(new Date("1999-04-15"))).toBe("1999-00");
    expect(currentAcademicYear(new Date("2099-04-15"))).toBe("2099-00");
  });

  it("treats IST early-morning April 1 as the new academic year, even when UTC is still March 31", () => {
    // Vercel runs in UTC. A teacher in India at 02:00 IST on April 1 sees
    // 20:30 UTC March 31 on the server side. Without an Asia/Kolkata hint
    // the function would hand them last year's prefilled value.
    const istEarlyApril1 = new Date("2026-03-31T20:30:00Z"); // April 1 02:00 IST
    expect(currentAcademicYear(istEarlyApril1)).toBe("2026-27");
  });

  it("treats UTC-April-1 / IST-still-March-31 as the prior academic year", () => {
    // Symmetric edge: 14:00 UTC April 1 = 19:30 IST April 1 (already new year).
    // 18:00 UTC March 31 = 23:30 IST March 31 (still old year). The case
    // worth pinning is the latter — the IST instant should drive the math.
    const istLateMarch31 = new Date("2026-03-31T18:00:00Z"); // March 31 23:30 IST
    expect(currentAcademicYear(istLateMarch31)).toBe("2025-26");
  });
});

describe("validateAcademicYear", () => {
  it("accepts the canonical 4-2 format with consistent year math", () => {
    expect(validateAcademicYear("2026-27")).toBeNull();
    expect(validateAcademicYear("2025-26")).toBeNull();
    expect(validateAcademicYear("2099-00")).toBeNull();
  });

  it("rejects malformed input", () => {
    expect(validateAcademicYear("2026")).toMatch(/format/i);
    expect(validateAcademicYear("2026/27")).toMatch(/format/i);
    expect(validateAcademicYear("26-27")).toMatch(/format/i);
    expect(validateAcademicYear("2026-2027")).toMatch(/format/i);
    expect(validateAcademicYear("")).toMatch(/format/i);
  });

  it("catches the off-by-one mistake (most common typo)", () => {
    // A teacher might type 2026-26 or 2025-27 — wrong by one. We surface
    // a helpful suggestion rather than just rejecting the format.
    const result = validateAcademicYear("2026-26");
    expect(result).toContain("2026-27");
  });

  it("trims surrounding whitespace before validating", () => {
    expect(validateAcademicYear("  2026-27  ")).toBeNull();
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
