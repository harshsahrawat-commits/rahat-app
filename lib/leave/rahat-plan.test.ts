import { describe, expect, it } from "vitest";
import type { PlanColleague } from "./long-leave-plan";
import { keptPlan, madeFrom, madeFromText, planChanges, planFromKept, planProblems, type KeptPlan, type PlanFacts } from "./rahat-plan";
import { at, facts, her, person } from "./rahat-plan-bank";

/**
 * What a plan Rahat's model writes for a long leave must pass before anybody
 * sees it, and when it stops holding (docs/leave.md, "The plan for a long
 * leave"). Mrs Sharma teaches English, is Class teacher of 3-A and is away
 * from 4 January to 31 March 2027. The numbered checks are those of the plan
 * for this feature.
 */

const E3A = her("English, 3-A", "Mon 1, Wed 1");
const E3B = her("English, 3-B", "Mon 2, Wed 2");
const RAO = person("Neha Rao", { "English, 5-A": "Mon 2" });
const NAIR = person("Ravi Nair", { "English, 6-A": "Tue 5" });
const VERMA = person("Amit Verma", { "Maths, 3-A": "Tue 7, Thu 7" });

const EXAMS = { id: "x1", kind: "exam" as const, name: "Third term exams", startsOn: "2027-02-15", endsOn: "2027-02-20", marksDueOn: "2027-02-27", forLabels: ["English, 3-B"], groupIds: ["English, 3-B"] };
const SCHOOL = facts({
  groups: [E3A, E3B],
  sections: ["3-A"],
  people: [RAO, NAIR, VERMA],
  duties: [{ id: "d1", label: "Leave approver (Class 3)" }],
  events: [EXAMS],
});
const GOOD: KeptPlan = {
  summary: "Colleagues can take both classes. Prepare for the exams of 15 February first.",
  groups: [
    { group: "English, 3-A", staff: "Neha Rao", reason: "Teaches English and is free then." },
    { group: "English, 3-B", staff: "Ravi Nair", reason: "Teaches English and is free then." },
  ],
  posts: [{ section: "3-A", staff: "Amit Verma", reason: "Teaches 3-A already." }],
  papers: [{ group: "English, 3-B", staff: "Ravi Nair", reason: "Teaches the class by then." }],
  duties: [{ duty: "d1", staff: "Ravi Nair", reason: "Has no other responsibility." }],
  events: [],
};
const withClass = (group: string, staff: string | null): KeptPlan => ({ ...GOOD, groups: GOOD.groups.map((g) => (g.group === group ? { ...g, staff } : g)) });

describe("a plan nobody could follow is refused", () => {
  it("a plan that answers everything within the rules stands", () => {
    expect(planProblems(SCHOOL, GOOD)).toEqual([]);
  });

  it("check 1: Mrs Rao teaches 5-A on Monday period 2, so a plan that gives her 3-B's English then is refused", () => {
    expect(planProblems(SCHOOL, withClass("English, 3-B", "Neha Rao"))).toEqual(["Neha Rao cannot take English, 3-B: only the people listed under it can."]);
  });

  it("check 1: nobody is given two of her classes in the same period", () => {
    const f = facts({ groups: [her("English, 3-A", "Mon 1"), her("English, 4-A", "Mon 1")], people: [NAIR] });
    const plan: KeptPlan = { summary: "", groups: ["English, 3-A", "English, 4-A"].map((group) => ({ group, staff: "Ravi Nair", reason: "" })), posts: [], papers: [], duties: [], events: [] };
    expect(planProblems(f, plan)).toEqual(["Ravi Nair is given English, 3-A and English, 4-A in the same period (Monday, Period 1)."]);
  });

  it("check 2: with one extra period a day allowed, two of her classes on Monday cannot both go to Mr Nair; with two allowed they can", () => {
    const both = withClass("English, 3-A", "Ravi Nair");
    const one: PlanFacts = { ...SCHOOL, rules: { ...SCHOOL.rules, maxADay: 1 } };
    expect(planProblems(one, both)).toEqual([
      "Ravi Nair is given 2 extra periods on Monday; the most the school allows is 1.",
      "Ravi Nair is given 2 extra periods on Wednesday; the most the school allows is 1.",
    ]);
    expect(planProblems(SCHOOL, both)).toEqual([]);
  });

  it("check 3: 3-B's paper in the exam week needs an answer, from someone who teaches English or takes 3-B", () => {
    expect(planProblems(SCHOOL, { ...GOOD, papers: [] })).toEqual(["The papers of English, 3-B has no answer."]);
    expect(planProblems(SCHOOL, { ...GOOD, papers: [{ group: "English, 3-B", staff: "Amit Verma", reason: "" }] })).toEqual([
      "Amit Verma does not teach the subject of English, 3-B, so cannot set and mark its papers.",
    ]);
    expect(planProblems(SCHOOL, { ...GOOD, papers: [{ group: "English, 3-B", staff: "Neha Rao", reason: "" }] })).toEqual([]);
    expect(planProblems(SCHOOL, { ...GOOD, papers: [{ group: "English, 3-B", staff: null, reason: "" }] })).toEqual([
      "The papers of English, 3-B go to a temporary teacher, but the class goes to Ravi Nair.",
    ]);
  });

  it("check 4: her Leave approver duty must be answered: a colleague at work, or nobody", () => {
    expect(planProblems(SCHOOL, { ...GOOD, duties: [] })).toEqual(["Leave approver (Class 3) has no answer."]);
    expect(planProblems(SCHOOL, { ...GOOD, duties: [{ duty: "d1", staff: null, reason: "" }] })).toEqual([]);
    expect(planProblems(SCHOOL, { ...GOOD, duties: [{ duty: "d1", staff: "someone else", reason: "" }] })).toEqual([
      "A responsibility or an event names someone who is not on the list of colleagues.",
    ]);
  });

  it("check 5: with no English teacher free for 3-B, only a temporary teacher will do, not Mr Verma who teaches it Maths", () => {
    const f = facts({ groups: [E3B], people: [RAO, person("Amit Verma", { "Maths, 3-B": "Tue 7" })] });
    const plan = (staff: string | null): KeptPlan => ({ summary: "", groups: [{ group: "English, 3-B", staff, reason: "" }], posts: [], papers: [], duties: [], events: [] });
    expect(planProblems(f, plan("Amit Verma"))).toEqual(["Amit Verma cannot take English, 3-B: only the people listed under it can."]);
    expect(planProblems(f, plan(null))).toEqual([]);
    expect(planFromKept(plan(null), f)?.periodsLeft).toBe(2);
  });

  it("check 5: a class left to a temporary teacher stands, its paper with it", () => {
    expect(planProblems(SCHOOL, { ...withClass("English, 3-B", null), papers: [{ group: "English, 3-B", staff: null, reason: "" }] })).toEqual([]);
  });

  it("check 6: words that say or guess why she is away are refused, unless they are the school's own name for an event", () => {
    const why = ["The plan says or guesses why the teacher is away. Leave that out."];
    expect(planProblems(SCHOOL, { ...GOOD, summary: "While the teacher is on maternity leave, colleagues take both." })).toEqual(why);
    expect(planProblems(SCHOOL, { ...GOOD, posts: [{ ...GOOD.posts[0]!, reason: "The teacher is unwell." }] })).toEqual(why);
    const checkUp = { id: "e1", kind: "event" as const, name: "Medical check-up day", startsOn: "2027-02-01", endsOn: "2027-02-01", marksDueOn: null, forLabels: [], groupIds: [] };
    const f = { ...SCHOOL, events: [EXAMS, checkUp] };
    expect(planProblems(f, { ...GOOD, events: [{ event: "e1", staff: "Amit Verma", what: "Takes 3-A to the Medical check-up day." }] })).toEqual([]);
  });

  it("a class left out, answered twice or not hers, and a stand-in who can't be one, are each named", () => {
    expect(planProblems(SCHOOL, { ...GOOD, groups: [GOOD.groups[0]!, GOOD.groups[0]!, { group: "Hindi, 9-A", staff: null, reason: "" }] })).toEqual([
      "English, 3-A is answered twice.",
      "An answer names a class that is not on the list.",
      "English, 3-B has no answer.",
    ]);
    // Mr Nair teaches 3-A nothing.
    expect(planProblems(SCHOOL, { ...GOOD, posts: [{ section: "3-A", staff: "Ravi Nair", reason: "" }] })).toEqual(["Ravi Nair cannot stand in as Class teacher of 3-A: only the people listed under it can."]);
    const two = facts({ groups: [], sections: ["3-A", "3-B"], people: [person("Amit Verma", { "Maths, 3-A": "Tue 7", "Maths, 3-B": "Tue 8" })] });
    expect(planProblems(two, { ...GOOD, groups: [], papers: [], duties: [], posts: ["3-A", "3-B"].map((section) => ({ section, staff: "Amit Verma", reason: "" })) })).toEqual(["Amit Verma stands in as Class teacher of two Sections."]);
  });
});

describe("the kept plan on the page and for Apply", () => {
  const left = { groups: SCHOOL.groups, sections: SCHOOL.sections, colleagues: SCHOOL.colleagues, rules: SCHOOL.rules };

  it("reads back in the shape Apply uses, each with Rahat's reason, and the periods a week for a temporary teacher", () => {
    expect(planFromKept(withClass("English, 3-B", null), left)).toEqual({
      groups: [
        { groupId: "English, 3-A", label: "English, 3-A", periodsAWeek: 2, takenBy: { staffId: "Neha Rao", name: "Neha Rao", knows: "subject" }, reason: "Teaches English and is free then." },
        { groupId: "English, 3-B", label: "English, 3-B", periodsAWeek: 2, takenBy: null, reason: "Teaches English and is free then." },
      ],
      classTeacher: [{ sectionId: "3-A", label: "3-A", standIn: { staffId: "Amit Verma", name: "Amit Verma", periodsAWeek: 2 }, reason: "Teaches 3-A already." }],
      periodsLeft: 2,
    });
  });

  it("holds for the rest once 3-A was handed over, and not once Mr Nair can no longer take 3-B", () => {
    expect(planFromKept(GOOD, { ...left, groups: [E3B] })?.groups.map((g) => g.takenBy?.name)).toEqual(["Ravi Nair"]);
    expect(planFromKept(GOOD, { ...left, colleagues: [RAO, VERMA] })).toBeNull();
    expect(planFromKept(GOOD, { ...left, groups: [...left.groups, her("English, 4-A", "Fri 1")] })).toBeNull();
  });

  it("something that is no plan of Rahat's reads as none", () => {
    expect(keptPlan(GOOD)).toEqual(GOOD);
    expect(keptPlan({ groups: [] })).toBeNull();
    expect(keptPlan(null)).toBeNull();
  });
});

describe("check 8: what changed after the plan was written", () => {
  const made = (more: { groups?: typeof SCHOOL.groups; people?: PlanColleague[]; rules?: Partial<PlanFacts["rules"]>; away?: string[]; endsOn?: string; duties?: PlanFacts["duties"]; tests?: PlanFacts["tests"] } = {}) =>
    madeFrom(
      { groups: more.groups ?? SCHOOL.groups, sections: SCHOOL.sections, colleagues: more.people ?? SCHOOL.colleagues },
      { rules: { ...SCHOOL.rules, ...more.rules }, duties: more.duties ?? SCHOOL.duties, events: SCHOOL.events, tests: more.tests ?? [], endsOn: more.endsOn ?? "2027-03-31", leavesOn: null, away: new Set(more.away ?? []) },
    );
  const was = madeFromText(made());

  it("nothing changed: the plan still holds, however the lists are ordered and whatever substitutions were taken since", () => {
    const people = [...SCHOOL.colleagues].reverse().map((c) => ({ ...c, coversThisMonth: 7 }));
    expect(planChanges(was, made({ people, groups: [...SCHOOL.groups].reverse() }))).toEqual({ stops: [], since: [] });
  });

  it("a timetable changed on 6 January, for her or for who is free, stops it and is named", () => {
    expect(planChanges(was, made({ groups: [her("English, 3-A", "Mon 1, Thu 1"), E3B] }))).toEqual({ stops: ["timetable"], since: [] });
    const busier = { ...NAIR, busy: new Set([...NAIR.busy, ...at("Mon 2").map((s) => `${s.weekday}:${s.periodId}`)]) };
    const nair = person("Ravi Nair", { "English, 6-A": "Tue 5, Mon 2" });
    expect(nair.busy.size).toBe(busier.busy.size);
    expect(planChanges(was, made({ people: [RAO, nair, VERMA] }))).toEqual({ stops: ["timetable"], since: [] });
  });

  it("a colleague's new leave stops it only when they could have taken something of hers", () => {
    expect(planChanges(was, made({ away: ["Ravi Nair"] }))).toEqual({ stops: ["leave"], since: [] });
    expect(planChanges(was, made({ away: ["A colleague who teaches neither"] }))).toEqual({ stops: [], since: [] });
  });

  it("new dates and new school rules are each named by themselves", () => {
    expect(planChanges(was, made({ endsOn: "2027-02-28" })).stops).toEqual(["dates"]);
    expect(planChanges(was, made({ rules: { maxADay: 1 } })).stops).toEqual(["rules"]);
  });

  it("a new test or duty leaves who takes each class as it is, and is only mentioned", () => {
    expect(planChanges(was, made({ duties: [] }))).toEqual({ stops: [], since: ["duties"] });
    expect(planChanges(was, made({ tests: [{ groupId: "English, 3-A", name: "Unit test", heldOn: "2027-01-20", marksDueOn: null }] }))).toEqual({ stops: [], since: ["events"] });
  });

  it("a plan whose facts can't be read is never applied", () => {
    expect(planChanges("not json", made()).stops).toEqual(["timetable"]);
    expect(planChanges("null", made()).stops).toEqual(["timetable"]);
  });
});
