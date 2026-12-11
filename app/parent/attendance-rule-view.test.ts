// Tests what the family reads about an attendance rule, on the child's page and on the leave form.
import { describe, expect, it } from "vitest";
import { standingOf, type AttendanceRule } from "@/lib/attendance-rules/count";
import type { ChildRule, ChildRules } from "@/lib/attendance-rules/parent";
import { leaveLines, ruleLines, RULE_WORDS } from "./attendance-rule-view";

const TODAY = "2026-11-23";
const board: AttendanceRule = {
  id: "r-board",
  setBy: "board",
  minPercent: 75,
  countedUntil: "2027-01-01",
  closeDays: 5,
  source: "CBSE circular of 4 August 2025",
};

/** A rule with the child's standing from their days and the school days to come. */
function withStanding(
  counts: { present: number; absent?: number; approvedLeave?: number; medicalLeave?: number },
  toCome: number,
  rule: AttendanceRule = board,
  today = TODAY,
  toldAhead = 0,
): ChildRule {
  const c = { absent: 0, approvedLeave: 0, medicalLeave: 0, ...counts };
  return { ...rule, className: "Class X", standing: standingOf(c, rule, today, toCome, toldAhead), toldAhead };
}

describe("ruleLines", () => {
  it("names the rule, where the child stands and what they can still miss, and its source", () => {
    // 90 of 100 is 90%; 30 to come: 100 (120) - 75 (130) = 2250, so 22 more.
    const lines = ruleLines("Aarav", withStanding({ present: 90, absent: 6, approvedLeave: 3, medicalLeave: 1 }, 30));
    expect(lines).toEqual({
      rule: "The Board's rule for Class X: at least 75% attendance, counted up to 1 January 2027.",
      standing: "Aarav is at 90.0% and can miss 22 more school days up to 1 January 2027 and still meet it.",
      needsCare: false,
      away: "Every day away counts, leave included: 6 absent, 3 on leave, 1 on medical leave.",
      source: "From: CBSE circular of 4 August 2025",
    });
  });

  it("says the child meets it with no school day left, never that they can miss 0 more", () => {
    // 95 of 100 on 28 December, no school day left before 1 January.
    expect(ruleLines("Aarav", withStanding({ present: 95, absent: 5 }, 0, board, "2026-12-28")).standing).toBe(
      "Aarav is at 95.0% and meets it, with no school days left up to 1 January 2027.",
    );
    // The two days left both on a leave already told.
    expect(ruleLines("Aarav", withStanding({ present: 95, absent: 5 }, 2, board, "2026-12-28", 2)).standing).toBe(
      "Aarav is at 95.0% and meets it, with no other school days left up to 1 January 2027. That counts the 2 school days of leave already told.",
    );
  });

  it("says when the child is close, under but able to reach it, or no longer able to", () => {
    // 78 of 100, 20 to come: 100 (98) - 75 (120) = 800, so 8; close at 10.
    const close = ruleLines("Aarav", withStanding({ present: 78, absent: 22 }, 20, { ...board, closeDays: 10 }));
    expect(close.standing).toBe("Aarav is at 78.0% and can miss only 8 more school days up to 1 January 2027 and still meet it.");
    expect(close.needsCare).toBe(true);
    // 70 of 100, 40 to come: 100 (110) - 75 (140) = 500, so 5 of 40.
    expect(ruleLines("Aarav", withStanding({ present: 70, absent: 30 }, 40)).standing).toBe(
      "Aarav is at 70.0%, under the line. Being in school on all but 5 of the 40 school days left up to 1 January 2027 brings Aarav back to it.",
    );
    // The same with 3 of the 40 days on a leave already told: 5 less 3, so 2 of the 37 other days.
    expect(ruleLines("Aarav", withStanding({ present: 70, absent: 30 }, 40, board, TODAY, 3)).standing).toBe(
      "Aarav is at 70.0%, under the line. Being in school on all but 2 of the 37 other school days left up to 1 January 2027 brings Aarav back to it. That counts the 3 school days of leave already told.",
    );
    // 5 told: none to spare, every one of the 35 other days.
    expect(ruleLines("Aarav", withStanding({ present: 70, absent: 30 }, 40, board, TODAY, 5)).standing).toBe(
      "Aarav is at 70.0%, under the line. Being in school on every one of the 35 other school days left up to 1 January 2027 brings Aarav back to it. That counts the 5 school days of leave already told.",
    );
    // 10 of 12 (83.3%), meeting a 75% line, 6 to come with 3 on a leave already told: even in school on
    // the other 3 days Aarav ends at 13 of 18, 72%. Not "close": no longer able to meet it.
    const told = ruleLines("Aarav", withStanding({ present: 10, absent: 2 }, 6, { ...board, closeDays: 2, countedUntil: "2026-11-28" }, TODAY, 3));
    expect(told.standing).toBe(
      "Aarav is at 83.3% today, but can no longer meet the line by 28 November 2026, even in school on every other day left. Speak to the Class teacher about it. That counts the 3 school days of leave already told.",
    );
    expect(told.needsCare).toBe(true);
    // 60 of 100, 10 to come: cannot reach it.
    expect(ruleLines("Aarav", withStanding({ present: 60, absent: 40 }, 10)).standing).toBe(
      "Aarav is at 60.0%, under the line, and can no longer reach it by 1 January 2027. Speak to the Class teacher about it.",
    );
  });

  it("Aarav, present on 373 of 500 marked days, reads 74.6% on his mother's page, under the line", () => {
    // 373 of 500 is 74.6%; 20 to come: 100 (393) - 75 (520) = 300, so 3 of the 20.
    expect(ruleLines("Aarav", withStanding({ present: 373, absent: 127 }, 20)).standing).toBe(
      "Aarav is at 74.6%, under the line. Being in school on all but 3 of the 20 school days left up to 1 January 2027 brings Aarav back to it.",
    );
  });

  it("a child at 74.96% reads 74.9% there, never 75.0%", () => {
    expect(ruleLines("Aarav", withStanding({ present: 1874, absent: 626 }, 20)).standing.startsWith("Aarav is at 74.9%, under the line.")).toBe(true);
  });

  it("gives no verdict early, and the final figure once the rule's day has passed", () => {
    expect(ruleLines("Aarav", withStanding({ present: 0 }, 30)).standing).toBe("Nothing is marked for Aarav this school year yet.");
    expect(ruleLines("Aarav", withStanding({ present: 4, absent: 1 }, 30)).standing).toBe(
      "Aarav is at 80.0% so far. Rahat says where Aarav stands once 10 days are marked.",
    );
    const after = "2027-01-05";
    expect(ruleLines("Aarav", withStanding({ present: 80, absent: 20 }, 0, board, after)).standing).toBe(
      "Counted up to 1 January 2027, Aarav was at 80.0%, meeting it.",
    );
    expect(ruleLines("Aarav", withStanding({ present: 70, absent: 30 }, 0, board, after)).standing).toBe(
      "Counted up to 1 January 2027, Aarav was at 70.0%, under the line.",
    );
  });

  it("says until when the register can still be corrected after the rule's day, so the family does not take the figure as closed (#996)", () => {
    const open = { ...withStanding({ present: 70, absent: 30 }, 0, board, "2027-01-03"), correctableUntil: "2027-01-07" };
    expect(ruleLines("Aarav", open).standing).toBe(
      "Counted up to 1 January 2027, Aarav was at 70.0%, under the line. The register for the last few days up to 1 January 2027 can still be corrected until 7 January 2027, and the figure is final after that.",
    );
    // Nothing to say of a figure with no day marked, or once the register is closed.
    expect(ruleLines("Aarav", { ...withStanding({ present: 0 }, 0, board, "2027-01-03"), correctableUntil: "2027-01-07" }).standing).toBe(
      "Nothing is marked for Aarav this school year yet.",
    );
    expect(ruleLines("Aarav", { ...open, correctableUntil: null }).standing).toBe("Counted up to 1 January 2027, Aarav was at 70.0%, under the line.");
  });

  it("counts a leave already told against what the child can still miss, and says so", () => {
    // 90 of 100, 30 to come, 22 more; 4 of them already told as leave: 18 more.
    expect(ruleLines("Aarav", withStanding({ present: 90, absent: 10 }, 30, board, TODAY, 4)).standing).toBe(
      "Aarav is at 90.0% and can miss 18 more school days up to 1 January 2027 and still meet it. That counts the 4 school days of leave already told.",
    );
    // No word of it before a verdict, or once the day has passed.
    expect(ruleLines("Aarav", withStanding({ present: 4, absent: 1 }, 30, board, TODAY, 4)).standing).not.toMatch(/already told/);
  });

  it("leaves out the days away and the source when there are none", () => {
    const lines = ruleLines("Aarav", withStanding({ present: 20 }, 30, { ...board, setBy: "school", source: null }));
    expect(lines.rule).toBe("The school's own rule for Class X: at least 75% attendance, counted up to 1 January 2027.");
    expect([lines.away, lines.source]).toEqual([null, null]);
  });
});

describe("leaveLines", () => {
  // 78 of 100, today unmarked; the school days to come are 23 November to 4 December, Monday to Saturday.
  const openDays = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];
  const rule = withStanding({ present: 78, absent: 22 }, 11, { ...board, countedUntil: "2026-12-04" });
  // 100 (89) - 75 (111) = 575, so 5 more.
  const context: ChildRules = { today: TODAY, markedToday: false, openDays, toldDays: [], rules: [rule] };

  it("says what the leave's school days leave the child able to miss", () => {
    // Thursday 26 to Monday 30 November: Thursday, Friday, Saturday and Monday, Sunday not a school day.
    expect(leaveLines("Aarav", context, [], "2026-11-26", "2026-11-30")).toEqual([
      "This leave is 4 school days counted under the Board's rule: Aarav could then miss 1 more school day up to 4 December 2026 and still meet it.",
    ]);
    expect(leaveLines("Aarav", context, [], "2026-11-26", "2026-11-26")).toEqual([
      "This leave is 1 school day counted under the Board's rule: Aarav could then miss 4 more school days up to 4 December 2026 and still meet it.",
    ]);
  });

  it("says a child well above the line still meets it when the leave takes every school day left", () => {
    // 95 of 100 with the last 2 school days, 3 and 4 December, to come: a leave for both takes every day left.
    const ample: ChildRules = {
      ...context,
      today: "2026-12-03",
      openDays: ["2026-12-03", "2026-12-04"],
      rules: [withStanding({ present: 95, absent: 5 }, 2, { ...board, countedUntil: "2026-12-04" }, "2026-12-03")],
    };
    expect(leaveLines("Aarav", ample, [], "2026-12-03", "2026-12-04")).toEqual([
      "This leave is 2 school days counted under the Board's rule: Aarav would still meet it, with no other school days left up to 4 December 2026.",
    ]);
  });

  it("warns when the leave would put the line out of reach, and when it already is", () => {
    expect(leaveLines("Aarav", context, [], "2026-11-23", "2026-11-30")).toEqual([
      "This leave is 7 school days counted under the Board's rule: it would leave Aarav unable to reach 75% by 4 December 2026.",
    ]);
    const short: ChildRules = { ...context, rules: [withStanding({ present: 60, absent: 40 }, 11, { ...board, countedUntil: "2026-12-04" })] };
    expect(leaveLines("Aarav", short, [], "2026-11-26", "2026-11-26")).toEqual([
      "This leave adds 1 school day away under the Board's rule; Aarav already cannot reach 75% by 4 December 2026.",
    ]);
  });

  it("says nothing about a rule for days after its day, and nothing for days that are not a leave yet", () => {
    expect(leaveLines("Aarav", context, [], "2026-12-07", "2026-12-08")).toEqual([]);
    expect(leaveLines("Aarav", context, [], "2026-11-30", "2026-11-26")).toEqual([]);
    expect(leaveLines("Aarav", context, [], "", "")).toEqual([]);
    // Today is still to come only while the child has no mark today.
    expect(leaveLines("Aarav", { ...context, markedToday: true }, [], TODAY, TODAY)).toEqual([]);
  });

  it("does not count again a day a leave already told covers", () => {
    // 4 days told for 30 November to 3 December: 5 - 4 = 1 more to begin with.
    const told: ChildRules = {
      ...context,
      toldDays: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"],
      rules: [withStanding({ present: 78, absent: 22 }, 11, { ...board, countedUntil: "2026-12-04" }, TODAY, 4)],
    };
    // 27 November to 1 December: only Friday and Saturday are new days away.
    expect(leaveLines("Aarav", told, [], "2026-11-27", "2026-12-01")).toEqual([
      "This leave is 2 school days counted under the Board's rule: it would leave Aarav unable to reach 75% by 4 December 2026.",
    ]);
  });

  it("gives no verdict on the form while the page gives none", () => {
    const early: ChildRules = { ...context, rules: [withStanding({ present: 1, absent: 3 }, 11, { ...board, countedUntil: "2026-12-04" })] };
    expect(leaveLines("Aarav", early, [], "2026-11-26", "2026-11-27")).toEqual([]);
  });

  it("names the tests that fall inside the leave, with or without a rule", () => {
    const tests = [
      { day: "2026-11-27", name: "Unit test 2", subject: "Mathematics" },
      { day: "2026-11-28", name: "Spelling test", subject: "English" },
      { day: "2026-12-10", name: "Half-yearly", subject: "Science" },
    ];
    expect(leaveLines("Aarav", null, tests, "2026-11-27", "2026-11-27")).toEqual([
      "A test falls inside this leave: Mathematics, Unit test 2, on Friday, 27 November 2026.",
    ]);
    expect(leaveLines("Aarav", null, tests, "2026-11-26", "2026-11-30")).toEqual([
      "Tests fall inside this leave: Mathematics, Unit test 2, on Friday, 27 November 2026; English, Spelling test, on Saturday, 28 November 2026.",
    ]);
    expect(leaveLines("Aarav", { ...context, rules: [] }, tests, "2026-12-01", "2026-12-04")).toEqual([]);
  });

  it("never shouts", () => {
    const all = [
      RULE_WORDS.heading,
      ...Object.values(RULE_WORDS.kinds),
      ...Object.values(RULE_WORDS.kindsInline),
      ...leaveLines("Aarav", context, [{ day: "2026-11-27", name: "Unit test 2", subject: "Mathematics" }], "2026-11-23", "2026-11-30"),
    ];
    for (const line of all) expect(line).not.toMatch(/!/);
  });
});
