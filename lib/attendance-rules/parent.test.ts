// Tests the family's view of a child's attendance rules: this year's rules, the standing, the days to come.
import { describe, expect, it } from "vitest";
import type { ChildPlace } from "@/lib/calendar/parent";
import type { AttendanceDay } from "@/lib/parent/attendance";
import { childRules, type ParentRuleRow } from "./parent";

// Monday 23 November 2026. With no calendar set, Monday to Saturday are school days.
const TODAY = "2026-11-23";
const place: ChildPlace = {
  from: "2026-04-01",
  to: "2027-03-31",
  sessionStarts: "2026-04-01",
  sessionEnds: "2027-03-31",
  calendar: { saturdays: null, classSaturdays: new Map(), days: [] },
};

const row = (over: Partial<ParentRuleRow>): ParentRuleRow => ({
  rule_id: "r-board",
  session_id: "s-2026",
  session_starts: "2026-04-01",
  session_ends: "2027-03-31",
  class_name: "Class X",
  set_by: "board",
  min_percent: 75,
  counted_until: "2026-11-28",
  close_days: 2,
  source: "CBSE circular of 4 August 2025",
  ...over,
});

/** Ten days present, one absent, one on medical leave, all before today. */
const days: AttendanceDay[] = [
  ...Array.from({ length: 10 }, (_, i) => ({ day: `2026-11-${String(i + 5).padStart(2, "0")}`, status: "present" as const })),
  { day: "2026-11-16", status: "absent" },
  { day: "2026-11-17", status: "medical_leave" },
  // Last school year's day is never counted under this year's rule.
  { day: "2026-03-20", status: "absent" },
];

describe("childRules", () => {
  it("keeps this school year's rules, the board's first, each with the child's standing and the school days to come", () => {
    const rules = childRules(
      [
        row({ rule_id: "r-school", set_by: "school", min_percent: 80, counted_until: "2026-11-30", source: null }),
        row({}),
        row({ rule_id: "r-old", session_id: "s-2025", session_starts: "2025-04-01", session_ends: "2026-03-31", counted_until: "2026-01-01" }),
      ],
      days,
      [place],
      TODAY,
    );
    expect(rules.today).toBe(TODAY);
    expect(rules.markedToday).toBe(false);
    expect(rules.rules.map((r) => r.id)).toEqual(["r-board", "r-school"]);
    // 10 of 12 is 83.3%; Monday to Saturday, today included, is 6 days to come: 100 (10 + 6) - 75 (12 + 6) = 250, so 2 more.
    expect(rules.rules[0]!.standing).toMatchObject({
      band: "close",
      marked: 12,
      present: 10,
      absent: 1,
      medicalLeave: 1,
      percent: 83.3,
      toCome: 6,
      canMiss: 2,
      final: false,
    });
    expect(rules.rules[0]).toMatchObject({ setBy: "board", className: "Class X", minPercent: 75, countedUntil: "2026-11-28", closeDays: 2 });
    // The school's own 80% to Monday 30 November: 7 days to come, 100 (17) - 80 (19) = 180, so 1 more, close.
    expect(rules.rules[1]!.standing).toMatchObject({ band: "close", toCome: 7, canMiss: 1 });
    // The school days from today to the last rule's day, Sunday left out.
    expect(rules.openDays).toEqual(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-30"]);
  });

  it("leaves today out of the days to come once the child has a mark today", () => {
    const rules = childRules([row({})], [...days, { day: TODAY, status: "present" }], [place], TODAY);
    expect(rules.markedToday).toBe(true);
    expect(rules.rules[0]!.standing).toMatchObject({ marked: 13, present: 11, toCome: 5 });
  });

  it("stops counting at the rule's day once it has passed, and gives no school days to come", () => {
    const rules = childRules([row({ counted_until: "2026-11-16" })], days, [place], TODAY);
    // Up to 16 November: 10 present of 11 marked, 90.9%, final.
    expect(rules.rules[0]!.standing).toMatchObject({ band: "met", marked: 11, percent: 90.9, final: true, toCome: 0, canMiss: null });
    expect(rules.openDays).toEqual([]);
    // The register for 16 November can be corrected until 22 November: by 23 November the figure is final.
    expect(rules.rules[0]!.correctableUntil).toBeNull();
    expect(childRules([row({ counted_until: "2026-11-20" })], days, [place], TODAY).rules[0]!.correctableUntil).toBe("2026-11-26");
    expect(childRules([row({})], days, [place], TODAY).rules[0]!.correctableUntil).toBeNull();
  });

  it("gives nothing for a child with no rule this year", () => {
    expect(childRules([], days, [place], TODAY)).toEqual({ today: TODAY, markedToday: false, openDays: [], toldDays: [], rules: [] });
  });

  it("takes the school days of a leave already told off what the child can still miss, not one taken back", () => {
    const leaves = [
      // Tuesday 24 to Thursday 26 November: 3 school days away already.
      { startsOn: "2026-11-24", endsOn: "2026-11-26", withdrawnAt: null },
      // Taken back: not counted.
      { startsOn: "2026-11-27", endsOn: "2026-11-27", withdrawnAt: "2026-11-20T10:00:00Z" },
      // Over: before today, already in the register.
      { startsOn: "2026-11-02", endsOn: "2026-11-03", withdrawnAt: null },
    ];
    const rules = childRules([row({ close_days: 0 })], days, [place], TODAY, leaves);
    expect(rules.rules[0]!.toldAhead).toBe(3);
    // 2 more, less the 3 told: none left, and 1 short.
    expect(rules.rules[0]!.standing).toMatchObject({ band: "close", toCome: 6, canMiss: -1 });
    expect(rules.toldDays).toEqual(["2026-11-24", "2026-11-25", "2026-11-26"]);
    // A leave told for today counts while today has no mark, not once it has one.
    const today = [{ startsOn: TODAY, endsOn: TODAY, withdrawnAt: null }];
    expect(childRules([row({})], days, [place], TODAY, today).rules[0]!.toldAhead).toBe(1);
    expect(childRules([row({})], [...days, { day: TODAY, status: "present" }], [place], TODAY, today).rules[0]!.toldAhead).toBe(0);
  });

  it("counts no school day before the rule's school year begins", () => {
    // A rule of a year that starts today counts from today, not from a day of the year before.
    const next = row({ session_starts: TODAY, session_ends: "2027-11-30", counted_until: "2026-11-25" });
    const rules = childRules([next], days, [place], TODAY);
    expect(rules.rules[0]!.standing).toMatchObject({ marked: 0, band: "early", toCome: 3 });
  });
});
