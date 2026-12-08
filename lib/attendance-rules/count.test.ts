import { describe, expect, it } from "vitest";
import {
  EARLY_DAYS,
  canMissOf,
  correctableUntil,
  countsFromDays,
  leaveEffect,
  meetsLine,
  percentDown,
  schoolDaysToCome,
  shownPercent,
  standingOf,
  worseBand,
  type DayCounts,
} from "./count";

const RULE = { minPercent: 75, countedUntil: "2027-01-01", closeDays: 5 };
const days = (present: number, absent = 0, approvedLeave = 0, medicalLeave = 0): DayCounts => ({ present, absent, approvedLeave, medicalLeave });

describe("the line, and the figure shown beside it", () => {
  it("74.6% is under 75%: the line is compared with the exact figure, and the figure shown keeps one decimal, rounded down", () => {
    // 97 of 130 is 74.6%.
    expect(meetsLine(97, 130, 75)).toBe(false);
    expect(percentDown(97, 130)).toBe(74.6);
    expect(meetsLine(75, 100, 75)).toBe(true);
    expect(percentDown(2, 3)).toBe(66.6);
    expect(percentDown(0, 0)).toBeNull();
  });

  it("Aarav, present on 373 of 500 marked days, reads 74.6%", () => {
    expect(percentDown(373, 500)).toBe(74.6);
    expect(shownPercent(74.6)).toBe("74.6%");
    expect(standingOf(days(373, 127), RULE, "2026-11-20", 20).percent).toBe(74.6);
  });

  it("against a 75% line, Aarav at 74.6% is Below", () => {
    const aarav = standingOf(days(373, 127), RULE, "2026-11-20", 20);
    expect(aarav.band).toBe("below");
    expect(aarav.meets).toBe(false);
  });

  it("a child at 74.96% reads 74.9%, never 75.0%", () => {
    // 1,874 of 2,500 is 74.96%.
    expect(meetsLine(1874, 2500, 75)).toBe(false);
    expect(percentDown(1874, 2500)).toBe(74.9);
    expect(shownPercent(percentDown(1874, 2500)!)).toBe("74.9%");
    expect(standingOf(days(1874, 626), RULE, "2026-11-20", 20).band).toBe("below");
  });

  it("shows one decimal even for a round figure, and never loses a tenth to floating-point rounding", () => {
    expect(shownPercent(80)).toBe("80.0%");
    expect(shownPercent(100)).toBe("100.0%");
    // 29 of 100 is 0.29 x 100 = 28.999999999999996 as a float; it must still read 29.0%.
    expect(percentDown(29, 100)).toBe(29);
    expect(percentDown(58, 100)).toBe(58);
    expect(percentDown(57, 100)).toBe(57);
  });

  it("can still miss: present P of M marked, R to come, a line of m%", () => {
    // 80 of 100 present, 20 to come, 75%: 100 (100 - k) >= 75 x 120, so k <= 10.
    expect(canMissOf(80, 100, 20, 75)).toBe(10);
    // Exactly on the line with nothing to come: none to spare.
    expect(canMissOf(75, 100, 0, 75)).toBe(0);
    // 60 of 100 present, 20 to come: even 20 more present days give 80 of 120 = 66%.
    expect(canMissOf(60, 100, 20, 75)).toBeLessThan(0);
    // 70 of 100, 40 to come: 110 of 140 = 78.5% with none missed; one miss gives 109 of 140 = 77.8%, ..., 5 gives 105 of 140 = 75%.
    expect(canMissOf(70, 100, 40, 75)).toBe(5);
  });
});

describe("where a child stands", () => {
  it("gives no verdict before ten days are marked", () => {
    const s = standingOf(days(5, 4), RULE, "2026-04-15", 150);
    expect(EARLY_DAYS).toBe(10);
    expect(s.band).toBe("early");
    expect(s.percent).toBe(55.5);
    expect(s.marked).toBe(9);
  });

  it("every day away counts as away, approved and medical leave included (the owner's answer 3a)", () => {
    // 80 present, 10 absent, 6 approved leave, 4 medical leave: 80 of 100.
    const s = standingOf(days(80, 10, 6, 4), RULE, "2026-11-20", 20);
    expect(s.marked).toBe(100);
    expect(s.percent).toBe(80);
    expect(s.medicalLeave).toBe(4);
    expect(s.canMiss).toBe(10);
    expect(s.band).toBe("met");
  });

  it("is close when it can miss closeDays school days or fewer, and below under the line", () => {
    // 79 of 100 with 20 to come: 100 (99 - k) >= 75 x 120 gives k <= 9.
    expect(standingOf(days(79, 21), RULE, "2026-11-20", 20).band).toBe("met");
    // 76 of 100 with 20 to come: k <= 6. With 5 as "close", still met; with 6, close.
    expect(standingOf(days(76, 24), RULE, "2026-11-20", 20).band).toBe("met");
    expect(standingOf(days(76, 24), { ...RULE, closeDays: 6 }, "2026-11-20", 20).band).toBe("close");
    // 75 of 100 with 20 to come: k <= 5.
    const close = standingOf(days(75, 25), RULE, "2026-11-20", 20);
    expect(close.band).toBe("close");
    expect(close.canMiss).toBe(5);
    // 74 of 100: below now, though a full attendance could still bring it back.
    const below = standingOf(days(74, 26), RULE, "2026-11-20", 20);
    expect(below.band).toBe("below");
    expect(below.meets).toBe(false);
    expect(below.canMiss).toBe(4);
    // 60 of 100: below, and out of reach.
    expect(standingOf(days(60, 40), RULE, "2026-11-20", 20).canMiss).toBeLessThan(0);
  });

  it("takes a leave already told off what the child can still miss", () => {
    // 79 of 100 with 20 to come: 9 more; 4 of them told as leave already: 5 more, and close.
    const told = standingOf(days(79, 21), RULE, "2026-11-20", 20, 4);
    expect([told.band, told.canMiss, told.toCome]).toEqual(["close", 5, 20]);
    // Never more told days than there are days to come.
    expect(standingOf(days(79, 21), RULE, "2026-11-20", 2, 9).canMiss).toBe(
      standingOf(days(79, 21), RULE, "2026-11-20", 2).canMiss! - 2,
    );
  });

  it("never says more days can be missed than are left, and is not close when every day left could be missed", () => {
    // 80 of 100 with 2 to come: missing both still leaves 80 of 102, 78%. It meets the line whatever happens.
    const safe = standingOf(days(80, 20), RULE, "2026-12-30", 2);
    expect([safe.band, safe.canMiss]).toEqual(["met", 2]);
    // With 1 of the 2 on a leave already told: 1 left to miss, still met.
    expect([standingOf(days(80, 20), RULE, "2026-12-30", 2, 1).band, standingOf(days(80, 20), RULE, "2026-12-30", 2, 1).canMiss]).toEqual(["met", 1]);
    // No school day left before the rule's day: nothing can change it, so met.
    expect(standingOf(days(76, 24), RULE, "2027-01-01", 0).band).toBe("met");
    // 76 of 100 with 10 to come: 100 (86) - 75 (110) = 350, so 3 of the 10 can be missed: still close.
    const close = standingOf(days(76, 24), RULE, "2026-12-15", 10);
    expect([close.band, close.canMiss]).toEqual(["close", 3]);
  });

  it("stops moving once the rule's day has passed: met or below, nothing to come", () => {
    const after = standingOf(days(74, 26), RULE, "2027-01-02", 50);
    expect(after.final).toBe(true);
    expect(after.band).toBe("below");
    expect(after.toCome).toBe(0);
    expect(after.canMiss).toBeNull();
    expect(standingOf(days(75, 25), RULE, "2027-01-02", 50).band).toBe("met");
    // On the rule's day itself it still counts.
    expect(standingOf(days(75, 25), RULE, "2027-01-01", 0).final).toBe(false);
    // A short child is "below" after the day even with few marks.
    expect(standingOf(days(2, 3), RULE, "2027-01-02", 0).band).toBe("below");
    // A child with no day marked at all gets no verdict, even after the day.
    const none = standingOf(days(0), RULE, "2027-01-02", 0);
    expect(none.band).toBe("early");
    expect(none.meets).toBe(false);
    expect(none.percent).toBeNull();
  });

  it("says until when the register up to the rule's day can still be corrected, from the day after it for a week", () => {
    expect(correctableUntil("2026-11-20", "2026-11-20")).toBeNull();
    expect(correctableUntil("2026-11-20", "2026-11-21")).toBe("2026-11-26");
    expect(correctableUntil("2026-11-20", "2026-11-26")).toBe("2026-11-26");
    expect(correctableUntil("2026-11-20", "2026-11-27")).toBeNull();
  });

  it("the stricter of two rules' bands", () => {
    expect(worseBand("met", "close")).toBe("close");
    expect(worseBand("below", "close")).toBe("below");
    expect(worseBand("early", "met")).toBe("met");
    expect(worseBand("early", "early")).toBe("early");
  });
});

describe("the days to come", () => {
  // Monday to Saturday open, Sunday off, and 25 December a holiday.
  const open = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 0 && d !== "2026-12-25";

  it("from tomorrow, and today too while the child has no mark today", () => {
    // Monday 21 December to Friday 1 January: 12 days, less Sunday the 27th and Christmas = 10.
    expect(schoolDaysToCome(open, "2026-12-21", "2027-01-01", false)).toBe(10);
    expect(schoolDaysToCome(open, "2026-12-21", "2027-01-01", true)).toBe(9);
    expect(schoolDaysToCome(open, "2027-01-02", "2027-01-01", false)).toBe(0);
  });
});

describe("a parent's register under a rule", () => {
  it("counts the rule's school year up to its day, one answer a day", () => {
    const register = [
      { day: "2026-03-30", status: "absent" as const },
      { day: "2026-04-01", status: "present" as const },
      { day: "2026-04-02", status: "approved_leave" as const },
      { day: "2026-04-03", status: "medical_leave" as const },
      { day: "2026-04-04", status: "absent" as const },
      { day: "2027-01-04", status: "absent" as const },
    ];
    expect(countsFromDays(register, "2026-04-01", "2027-01-01")).toEqual({ present: 1, absent: 1, approvedLeave: 1, medicalLeave: 1 });
  });
});

describe("what a leave does", () => {
  it("its school days on or before the rule's day are days away", () => {
    const s = standingOf(days(80, 20), RULE, "2026-11-20", 20);
    expect(s.canMiss).toBe(10);
    expect(leaveEffect(s, RULE, ["2026-11-20", "2026-11-21", "2026-11-23"], "2026-11-20", false)).toEqual({ days: 3, canMissAfter: 7 });
    // Today already has a mark: only the days after it are still to come.
    expect(leaveEffect(s, RULE, ["2026-11-20", "2026-11-21"], "2026-11-20", true)).toEqual({ days: 1, canMissAfter: 9 });
    // A leave after the rule's day, or already over, changes nothing under it.
    expect(leaveEffect(s, RULE, ["2027-01-04"], "2026-11-20", false)).toBeNull();
    expect(leaveEffect(s, RULE, ["2026-11-19"], "2026-11-20", false)).toBeNull();
    // A leave that would take the child out of reach.
    expect(leaveEffect(s, RULE, Array.from({ length: 12 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`), "2026-11-20", false)?.canMissAfter).toBe(-2);
    // Nothing once the rule's day has passed.
    expect(leaveEffect(standingOf(days(80, 20), RULE, "2027-01-02", 0), RULE, ["2027-01-04"], "2027-01-02", false)).toBeNull();
  });
});
