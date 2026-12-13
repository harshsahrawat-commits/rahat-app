import { describe, expect, it } from "vitest";
import type { NoticePlan } from "./notice-plan";
import { NOTICE_VIEW_WORDS as W, noticePlanView, theRest, type PlanNames } from "./notice-plan-view";

/**
 * "After Mrs Gupta leaves" in School set-up (L12 of docs/leaving-plan.md,
 * Part 3; the owner's answers 2 and A (a) of 29 November 2026; check 2):
 * what the admin reads from Rahat's plan for her notice period. Mrs Gupta
 * teaches Hindi to 6-A, 6-B, 6-C, 7-A and 7-B and is Class teacher of 6-B;
 * her last day is Thursday 31 December 2026.
 */

const PLAN: NoticePlan = {
  handoverOn: "2027-01-01",
  groups: [
    { groupId: "g6a", label: "Hindi, 6-A", periodsAWeek: 6, takenBy: { staffId: "verma", name: "Mr Verma", knows: "subject" }, subjectId: "hindi", sectionIds: ["s6a"], swap: null },
    {
      groupId: "g6c",
      label: "Hindi, 6-C",
      periodsAWeek: 6,
      takenBy: null,
      subjectId: "hindi",
      sectionIds: ["s6c"],
      swap: {
        staffId: "verma",
        name: "Mr Verma",
        moves: [{ lessonId: "l8a", groupId: "g8a", label: "Hindi, 8-A", weekday: 2, fromPeriodId: "p3", toWeekday: 2, toPeriodId: "p6" }],
      },
    },
    { groupId: "g7a", label: "Hindi, 7-A", periodsAWeek: 6, takenBy: { staffId: "iyer", name: "Mrs Iyer", knows: "subject" }, subjectId: "hindi", sectionIds: ["s7a"], swap: null },
    { groupId: "g6b", label: "Hindi, 6-B", periodsAWeek: 6, takenBy: null, subjectId: "hindi", sectionIds: ["s6b"], swap: null },
    { groupId: "g7b", label: "Hindi, 7-B", periodsAWeek: 6, takenBy: null, subjectId: "hindi", sectionIds: ["s7b"], swap: null },
  ],
  nextClassTeacher: [{ sectionId: "s6b", label: "6-B", standIn: null }],
  weeks: [
    { staffId: "iyer", name: "Mrs Iyer", periodsNow: 24, periodsWithPlan: 30, periodsWithSwaps: 30 },
    { staffId: "verma", name: "Mr Verma", periodsNow: 26, periodsWithPlan: 32, periodsWithSwaps: 38 },
  ],
  periodsLeft: 18,
  subjectNames: { hindi: "Hindi" },
  sectionLabels: { s6a: "6-A", s6b: "6-B", s6c: "6-C", s7a: "7-A", s7b: "7-B" },
};

const NAMES: PlanNames = { periods: { p3: "Period 3", p6: "Period 6" } };

describe("the admin reads Rahat's plan for Mrs Gupta's classes from the day after her last day (check 2)", () => {
  it("shows which of her Sections Mr Verma and Mrs Iyer can take in their free periods", () => {
    const view = noticePlanView(PLAN, new Set(), NAMES);
    expect(view.classes.map((c) => [c.label, c.who])).toEqual([
      ["Hindi, 6-A", W.takes("Mr Verma")],
      ["Hindi, 6-B", W.nobody],
      ["Hindi, 6-C", W.withSwap("Mr Verma")],
      ["Hindi, 7-A", W.takes("Mrs Iyer")],
      ["Hindi, 7-B", W.nobody],
    ]);
    // #1385: a colleague can be free and still not teach Hindi, so "free" alone misled.
    expect(W.nobody).toBe("Nobody who teaches it can take it: left for a new teacher");
  });

  it("shows the one-lesson swap that would let Mr Verma take 6-C, in words", () => {
    const view = noticePlanView(PLAN, new Set(), NAMES);
    const c6 = view.classes.find((c) => c.groupId === "g6c")!;
    expect(c6.moves).toEqual(["Move Mr Verma's Hindi, 8-A on Tuesday from Period 3 to Period 6, so Mr Verma can take Hindi, 6-C"]);
    expect(c6.approved).toBe(false);
  });

  it("without the swap approved, 6-C stays with what is left for a new Hindi teacher, and nothing of Mr Verma's moves", () => {
    const view = noticePlanView(PLAN, new Set(), NAMES);
    expect(view.hire).toBe("A Hindi teacher for 6-B, 6-C and 7-B, 18 periods a week, Class teacher of 6-B, from Friday 1 January.");
    expect(view.items.groups.find((g) => g.group === "g6c")).toBeUndefined();
    expect(view.items.groups.flatMap((g) => g.moves)).toEqual([]);
  });

  it("with the swap approved, 6-C goes to Mr Verma with his one lesson moved, and the new teacher's job shrinks to 12 periods", () => {
    const view = noticePlanView(PLAN, new Set(["g6c"]), NAMES);
    expect(view.hire).toBe("A Hindi teacher for 6-B and 7-B, 12 periods a week, Class teacher of 6-B, from Friday 1 January.");
    expect(view.items.groups.find((g) => g.group === "g6c")).toEqual({ group: "g6c", staff: "verma", moves: [{ lesson: "l8a", weekday: 2, period: "p6" }] });
  });

  it("shows what each colleague's week would become, with the swaps only once approved", () => {
    expect(noticePlanView(PLAN, new Set(), NAMES).weeks).toEqual([W.week("Mrs Iyer", 24, 30), W.week("Mr Verma", 26, 32)]);
    expect(noticePlanView(PLAN, new Set(["g6c"]), NAMES).weeks).toEqual([W.week("Mrs Iyer", 24, 30), W.week("Mr Verma", 26, 38)]);
  });

  it("names who becomes 6-B's Class teacher, or that nobody can and it is left for the new teacher", () => {
    expect(noticePlanView(PLAN, new Set(), NAMES).posts).toEqual([{ sectionId: "s6b", label: "6-B", who: W.postNobody }]);
    const withVerma = { ...PLAN, nextClassTeacher: [{ sectionId: "s6b", label: "6-B", standIn: { staffId: "verma", name: "Mr Verma", periodsAWeek: 6 } }] };
    expect(noticePlanView(withVerma, new Set(), NAMES).posts).toEqual([{ sectionId: "s6b", label: "6-B", who: W.postTakes("Mr Verma") }]);
  });

  it("says nothing is left for a new teacher when colleagues take everything", () => {
    const all = { ...PLAN, groups: PLAN.groups.filter((g) => g.takenBy), nextClassTeacher: [] };
    expect(noticePlanView(all, new Set(), NAMES).hire).toBeNull();
  });
});

describe("Give remaining: when the new Hindi teacher joins, she gets what nobody has taken (check 11)", () => {
  it("Mr Verma takes 6-A and, with his swap approved, 6-C, and Mrs Iyer 7-A: the new teacher gets 6-B and 7-B and the Class teacher post of 6-B", () => {
    expect(theRest(PLAN, new Set(["g6c"]))).toEqual({ groups: ["g6b", "g7b"], sections: ["s6b"] });
  });

  it("without the swap approved, 6-C is the new teacher's too, as the Hire line says", () => {
    expect(theRest(PLAN)).toEqual({ groups: ["g6b", "g6c", "g7b"], sections: ["s6b"] });
  });

  it("never gives the new teacher a class Rahat found a colleague for, nor a Class teacher post with a next holder", () => {
    const withVerma = { ...PLAN, nextClassTeacher: [{ sectionId: "s6b", label: "6-B", standIn: { staffId: "verma", name: "Mr Verma", periodsAWeek: 6 } }] };
    expect(theRest(withVerma)).toEqual({ groups: ["g6b", "g6c", "g7b"], sections: [] });
  });
});
