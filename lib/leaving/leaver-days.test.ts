/**
 * The last day a child's family still reads him (familyReadsUntil()), worked
 * out for the office's page from the school's own days for families (#1187).
 * The database decides the same in family_window_open() and
 * parent_children_display(); supabase/rls.integration.test.ts compares the two.
 */
import { describe, expect, it } from "vitest";
import { daysOver, familyReadsUntil } from "./leaver-days";

describe("until when Aarav's family reads him after his last day, Tuesday 15 December 2026", () => {
  it("at Sunrise School, which keeps families 30 days, until Thursday 14 January 2027, and no longer from Friday 15 January", () => {
    expect(familyReadsUntil("2026-12-15", 30)).toBe("2027-01-14");
    expect(daysOver("2026-12-15", 30, "2027-01-14")).toBe(false);
    expect(daysOver("2026-12-15", 30, "2027-01-15")).toBe(true);
  });

  it("at a school that chose nothing, Rahat's 90 days, until Monday 15 March 2027", () => {
    expect(familyReadsUntil("2026-12-15", 90)).toBe("2027-03-15");
  });

  it("at a school that keeps families no days, up to his last day only", () => {
    expect(familyReadsUntil("2026-12-15", 0)).toBe("2026-12-15");
    expect(daysOver("2026-12-15", 0, "2026-12-16")).toBe(true);
  });
});
