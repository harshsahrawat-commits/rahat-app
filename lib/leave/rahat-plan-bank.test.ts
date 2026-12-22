import { describe, expect, it } from "vitest";
import { slotKey, standInCandidates } from "./long-leave-plan";
import { classCandidates, eventsToAnswer, groupsWithPapers, planProblems, type KeptPlan, type PlanFacts } from "./rahat-plan";
import { BANK, rulesPlan, scorePlan, type BankCase } from "./rahat-plan-bank";
import { planText } from "./rahat-plan-writer";

/**
 * The answer keys of the bank of made-up leaves (./rahat-plan-bank.ts): each
 * can be met in full by a plan that breaks no rule, so a model that misses a
 * line missed it by its own doing. Free, and run with every change; the paid
 * run is ./rahat-plan.live.test.ts.
 */

const product = <T>(lists: T[][]): T[][] => lists.reduce<T[][]>((all, list) => all.flatMap((a) => list.map((x) => [...a, x])), [[]]);

/** The best score any allowed plan can reach: every way to give out her classes and Sections, then the best line for each paper, duty and event. */
function best(c: BankCase): number {
  const f = c.facts;
  const everyone = [null, ...f.colleagues.map((x) => x.staffId)];
  const right = (plan: KeptPlan) => scorePlan(c, plan).right;
  let top = -1;
  for (const who of product(f.groups.map((g) => [null, ...classCandidates(g, f.colleagues, f.rules).map((x) => x.colleague.staffId)]))) {
    for (const stand of product(f.sections.map((s) => [null, ...standInCandidates(s.sectionId, f.colleagues).map((x) => x.staffId)]))) {
      const plan: KeptPlan = {
        summary: "",
        groups: f.groups.map((g, i) => ({ group: g.groupId, staff: who[i]!, reason: "" })),
        posts: f.sections.map((s, i) => ({ section: s.sectionId, staff: stand[i]!, reason: "" })),
        papers: groupsWithPapers(f).map((g) => ({ group: g.groupId, staff: g.handedTo ?? who[f.groups.findIndex((x) => x.groupId === g.groupId)] ?? null, reason: "" })),
        duties: f.duties.map((d) => ({ duty: d.id, staff: null, reason: "" })),
        events: eventsToAnswer(f).map((e) => ({ event: e.id, staff: null, what: "" })),
      };
      if (planProblems(f, plan).length > 0) continue;
      for (const item of [...plan.papers, ...plan.duties, ...plan.events]) {
        const first = item.staff;
        let kept = { staff: first, right: right(plan) };
        for (const staff of everyone) {
          item.staff = staff;
          if (planProblems(f, plan).length === 0 && right(plan) > kept.right) kept = { staff, right: right(plan) };
        }
        item.staff = kept.staff;
      }
      top = Math.max(top, right(plan));
    }
  }
  return top;
}

describe("the bank of made-up long leaves", () => {
  it("has sixteen leaves, each named once", () => {
    expect(new Set(BANK.map((c) => c.id)).size).toBe(16);
  });

  it.each(BANK.map((c) => [c.id, c] as const))("%s: some allowed plan answers the whole key", (_id, c) => {
    expect(best(c)).toBe(c.key.length);
  });

  it.each(BANK.map((c) => [c.id, c] as const))("%s: the plan by the school's rules breaks no rule, but for a class it gives someone who doesn't teach the subject", (_id, c) => {
    const bare: PlanFacts = { ...c.facts, duties: [], events: [], tests: [] };
    const byRules = rulesPlan(bare);
    const teaches = (g: KeptPlan["groups"][number]) => bare.colleagues.some((x) => x.staffId === g.staff && x.subjects.has(bare.groups.find((y) => y.groupId === g.group)!.subjectId));
    expect(planProblems(bare, { ...byRules, groups: byRules.groups.map((g) => (teaches(g) ? g : { ...g, staff: null })) })).toEqual([]);
    expect(planText(c.facts).length).toBeGreaterThan(200);
  });

  it("the leave whose class could be shared: neither colleague is free for all of it, and between them they are", () => {
    const shared = BANK.filter((c) => c.ifShared);
    expect(shared.map((c) => c.id)).toEqual(["16-could-be-shared"]);
    const { facts: f, ifShared } = shared[0]!;
    const slots = f.groups.find((g) => g.label === ifShared!.label)!.slots.map(slotKey);
    const free = ifShared!.between.map((name) => slots.filter((s) => !f.colleagues.find((c) => c.name === name)!.busy.has(s)));
    expect(free.map((x) => x.length)).toEqual([3, 2]);
    expect(new Set(free.flat())).toEqual(new Set(slots));
  });

  it("scores no plan as nothing right, and names each line missed", () => {
    const c = BANK[4]!;
    expect(scorePlan(c, null)).toMatchObject({ right: 0, of: 3 });
    expect(scorePlan(c, { ...rulesPlan(c.facts), posts: [{ section: "3-A", staff: null, reason: "" }] })).toEqual({ right: 2, of: 3, missed: ["Amit Verma stands in as Class teacher of 3-A"], broken: [] });
  });
});
