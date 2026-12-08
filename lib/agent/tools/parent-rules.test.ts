// Tests the parent's Rahat bar read of a child's attendance rules, and of a leave being thought of, in the child's page's words.
import { describe, expect, it, vi } from "vitest";
import type { ChildTest } from "@/app/parent/attendance-rule-view";
import { standingOf, type DayCounts } from "@/lib/attendance-rules/count";
import type { ChildRule, ChildRules } from "@/lib/attendance-rules/parent";
import { addDays } from "@/lib/calendar/days";
import type { ParentChild } from "../briefing";
import { CHILD_RULES_TOOL, PARENT_RULE_WORDS as W, parentRuleTools, type ParentRuleReads } from "./parent-rules";
import type { ParentToolContext } from "./parents";
import type { AnyRahatTool } from "./shape";

vi.mock("server-only", () => ({}));

// Monday 23 November 2026, not marked yet; Monday to Saturday are school days: 35 from today to 1 January 2027.
const TODAY = "2026-11-23";
const AARAV: ParentChild = { id: "s-aarav", name: "Aarav Mehta", section: "10-A" };
const DIYA: ParentChild = { id: "s-diya", name: "Diya Mehta", section: "4-A" };

const OPEN: string[] = [];
for (let d = TODAY; d <= "2027-01-01"; d = addDays(d, 1)) if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) OPEN.push(d);

const board = (counts: DayCounts, toldAhead = 0): ChildRule => {
  const rule = { id: "r-board", setBy: "board" as const, minPercent: 75, countedUntil: "2027-01-01", closeDays: 5, source: "CBSE circular of 4 August 2025" };
  return { ...rule, className: "Class 10", standing: standingOf(counts, rule, TODAY, OPEN.length, toldAhead), toldAhead };
};
const rules = (list: ChildRule[], toldDays: string[] = []): ChildRules => ({ today: TODAY, markedToday: false, openDays: OPEN, toldDays, rules: list });
const AARAV_RULES = rules([board({ present: 70, absent: 25, approvedLeave: 2, medicalLeave: 3 })]);
const TESTS: ChildTest[] = [
  { day: "2026-12-01", name: "Unit test 2", subject: "Mathematics" },
  { day: "2026-12-10", name: "Unit test 3", subject: "Science" },
];

// The child's calendar: Monday to Saturday are school days, whether or not a rule counts them.
const schoolDays = async (_ctx: ParentToolContext, _id: string, from: string, to: string) => {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) days.push(d);
  return days;
};
function reads(over: Partial<ParentRuleReads> = {}): ParentRuleReads {
  return { rules: vi.fn(async () => AARAV_RULES), tests: vi.fn(async () => TESTS), schoolDays: vi.fn(schoolDays), ...over };
}
const context = (children: ParentChild[] = [AARAV]): ParentToolContext =>
  ({ db: {}, schoolId: "school", today: TODAY, children: async () => children }) as unknown as ParentToolContext;
const tool = (r: ParentRuleReads = reads(), children?: ParentChild[]): AnyRahatTool => parentRuleTools(context(children), r)[0]!;
const ask = (input: Partial<{ child: string | null; from: string | null; to: string | null }>, r: ParentRuleReads = reads(), children?: ParentChild[]) => {
  const t = tool(r, children);
  return t.run(t.input.parse({ child: null, from: null, to: null, ...input }), undefined);
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const out = (o: { output: unknown }) => o.output as any;

describe("child_attendance_rules", () => {
  it("is one read, named for the parent's tools", () => {
    expect(parentRuleTools(context(), reads()).map((t) => [t.name, t.does])).toEqual([[CHILD_RULES_TOOL, "read"]]);
  });

  it("says each rule and where the child stands in the words of the child's page, with a button to the child's attendance", async () => {
    const r = reads();
    const answer = await ask({}, r);
    expect(out(answer)).toEqual({
      child: "Aarav Mehta",
      rules: [
        {
          rule: "The Board's rule for Class 10: at least 75% attendance, counted up to 1 January 2027.",
          whereTheyStand: "Aarav is at 70.0%, under the line. Being in school on all but 3 of the 35 school days left up to 1 January 2027 brings Aarav back to it.",
          daysAway: "Every day away counts, leave included: 25 absent, 2 on leave, 3 on medical leave.",
          source: "From: CBSE circular of 4 August 2025",
        },
      ],
      onTheirPage: W.onPage("Aarav"),
    });
    expect(answer.links).toEqual([{ href: "/parent/children/s-aarav#register", title: "Open Aarav's attendance" }]);
    // The tests are read only for a leave.
    expect(r.tests).not.toHaveBeenCalled();
  });

  it("tells the bar to take the first school days of the week a parent names a number of days in, and to say which it took, never to ask for the days (#998)", () => {
    const description = tool().description;
    expect(description).toContain("don't ask which days: take that many first school days of the week they name");
    expect(description).toContain("say which days you took, as the answer's days give them (they start at the first day still to come), and how many school days they are");
    // Asked once more at most, and only for a day that is not a school day, never for a day the rules leave out.
    expect(description).toContain("when the answer's schoolDays is fewer than they named, the days under notSchoolDays fell inside: ask once more");
    // Asked partway through the week, "this week" starts today, never on a day already gone by.
    expect(description).toContain("Monday on, or from today when they name this week");
  });

  it("says what a leave being thought of would do, names a test inside it and says the school's rule on a missed test isn't Rahat's to give", async () => {
    const answer = await ask({ child: "Aarav", from: "2026-11-30", to: "2026-12-02" });
    expect(out(answer).thisLeave).toEqual({
      days: "30 November 2026 to 2 December 2026",
      schoolDays: 3,
      whatItDoes: ["This leave is 3 school days counted under the Board's rule: Aarav could then miss no more school days up to 1 January 2027 and still meet it."],
      testsInside: "A test falls inside this leave: Mathematics, Unit test 2, on Tuesday, 1 December 2026.",
      missedTest: W.missedTest,
      note: W.only,
    });
    expect(answer.links).toEqual([
      { href: "/parent/children/s-aarav#register", title: "Open Aarav's attendance" },
      { href: "/parent/children/s-aarav#leave", title: "Open Aarav's leave" },
    ]);
  });

  it("doesn't count again a day a leave already told covers, and says a leave of no school day still to come changes nothing", async () => {
    const told = rules([board({ present: 70, absent: 25, approvedLeave: 2, medicalLeave: 3 }, 1)], ["2026-12-01"]);
    const answer = out(await ask({ from: "2026-11-30", to: "2026-12-02" }, reads({ rules: vi.fn(async () => told), tests: vi.fn(async () => []) })));
    expect(answer.rules[0].whereTheyStand).toContain("That counts the 1 school day of leave already told.");
    expect(answer.thisLeave.whatItDoes).toEqual([
      "This leave is 2 school days counted under the Board's rule: Aarav could then miss no more school days up to 1 January 2027 and still meet it.",
    ]);
    expect(answer.thisLeave.testsInside).toBeUndefined();
    // The leave's school days by the calendar: the day already told is still one of them.
    expect(answer.thisLeave.schoolDays).toBe(3);
    const sunday = out(await ask({ from: "2026-11-29", to: "2026-11-29" }));
    expect(sunday.thisLeave.whatItDoes).toEqual([W.noDays("Aarav")]);
    expect([sunday.thisLeave.schoolDays, sunday.thisLeave.notSchoolDays]).toEqual([0, ["29 November 2026"]]);
    // A leave begun on Saturday 21 November, asked about on Monday 23: only the days still to come count, as under the rules.
    const begun = out(await ask({ from: "2026-11-21", to: "2026-11-24" })).thisLeave;
    expect([begun.days, begun.schoolDays, begun.notSchoolDays]).toEqual(["23 November 2026 to 24 November 2026", 2, undefined]);
    expect(begun.whatItDoes[0]).toMatch(/^This leave is 2 school days counted under the Board's rule/);
    // Asked in the evening, once today's register is taken: today is gone by, so the days named start tomorrow.
    const marked = reads({ rules: vi.fn(async () => ({ ...AARAV_RULES, markedToday: true })) });
    const evening = out(await ask({ from: "2026-11-23", to: "2026-11-24" }, marked)).thisLeave;
    expect([evening.days, evening.schoolDays]).toEqual(["24 November 2026", 1]);
  });

  it("says a leave after the last day the rules count up to doesn't count under them", async () => {
    const after = out(await ask({ from: "2027-01-04", to: "2027-01-06" })).thisLeave;
    expect(after.whatItDoes).toEqual([W.after("1 January 2027")]);
    // Still three school days, so the bar doesn't stretch the leave looking for them.
    expect(after.schoolDays).toBe(3);
  });

  it("gives no verdict on a leave while too few days are marked", async () => {
    const early = rules([board({ present: 3, absent: 0, approvedLeave: 0, medicalLeave: 0 })]);
    const answer = out(await ask({ from: "2026-11-30", to: "2026-11-30" }, reads({ rules: vi.fn(async () => early) })));
    expect(answer.rules[0].whereTheyStand).toBe("Aarav is at 100.0% so far. Rahat says where Aarav stands once 10 days are marked.");
    expect(answer.thisLeave.whatItDoes).toEqual([W.noVerdict]);
  });

  it("says when the child's Class has no rule, still naming a test inside a leave", async () => {
    const answer = out(await ask({ from: "2026-12-01", to: "2026-12-01" }, reads({ rules: vi.fn(async () => rules([])) })));
    expect(answer.noRule).toBe("Aarav's Class has no attendance rule this school year.");
    expect(answer.thisLeave.whatItDoes).toEqual([]);
    expect(answer.thisLeave.testsInside).toBe("A test falls inside this leave: Mathematics, Unit test 2, on Tuesday, 1 December 2026.");
    expect(answer.thisLeave.schoolDays).toBe(1);
  });

  it("asks which child with two, and asks for a whole leave, the right way round, not too long and not over", async () => {
    expect((await ask({}, reads(), [AARAV, DIYA])).line).toBe("Which child?");
    expect(out(await ask({ child: "Diya" }, reads(), [AARAV, DIYA])).child).toBe("Diya Mehta");
    expect((await ask({ from: "2026-11-30" })).line).toBe("Half a leave");
    expect((await ask({ from: "2026-12-02", to: "2026-11-30" })).line).toBe("Days the wrong way round");
    expect((await ask({ from: "2026-11-30", to: "2027-02-28" })).line).toBe("Too long a leave");
    expect((await ask({ from: "2026-11-02", to: "2026-11-20" })).line).toBe("A leave already over");
  });
});
