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
      "The papers of English, 3-B go to nobody, but the class goes to Ravi Nair.",
    ]);
  });

  it("check 4: her Leave approver duty must be answered: a colleague at work, or nobody", () => {
    expect(planProblems(SCHOOL, { ...GOOD, duties: [] })).toEqual(["Leave approver (Class 3) has no answer."]);
    expect(planProblems(SCHOOL, { ...GOOD, duties: [{ duty: "d1", staff: null, reason: "" }] })).toEqual([]);
    expect(planProblems(SCHOOL, { ...GOOD, duties: [{ duty: "d1", staff: "someone else", reason: "" }] })).toEqual([
      '"someone else" is not on the list of colleagues, yet is named for a responsibility or an event.',
    ]);
  });

  it("check 5: with no English teacher free for 3-B, the plan may only say nobody, not Mr Verma who teaches it Maths", () => {
    const f = facts({ groups: [E3B], people: [RAO, person("Amit Verma", { "Maths, 3-B": "Tue 7" })] });
    const plan = (staff: string | null): KeptPlan => ({ summary: "", groups: [{ group: "English, 3-B", staff, reason: "" }], posts: [], papers: [], duties: [], events: [] });
    expect(planProblems(f, plan("Amit Verma"))).toEqual(["Amit Verma cannot take English, 3-B: only the people listed under it can."]);
    expect(planProblems(f, plan(null))).toEqual([]);
    expect(planFromKept(plan(null), f)?.periodsLeft).toBe(2);
  });

  it("check 5: a class nobody is free for stands, its paper with it", () => {
    // Mr Nair teaches 6-A in 3-B's Monday period, and Mrs Rao 5-A.
    const busy = facts({ groups: [E3A, E3B], sections: ["3-A"], people: [RAO, person("Ravi Nair", { "English, 6-A": "Mon 2, Tue 5" }), VERMA], duties: SCHOOL.duties, events: [EXAMS] });
    expect(planProblems(busy, { ...withClass("English, 3-B", null), papers: [{ group: "English, 3-B", staff: null, reason: "" }] })).toEqual([]);
  });

  it("a class may not go to nobody while Mr Nair, with it, only just reaches the school's two extra periods a day", () => {
    const f = facts({ groups: [her("English, 3-A", "Mon 1"), her("English, 3-B", "Mon 2")], people: [NAIR] });
    const plan: KeptPlan = { summary: "", groups: [{ group: "English, 3-A", staff: "Ravi Nair", reason: "" }, { group: "English, 3-B", staff: null, reason: "" }], posts: [], papers: [], duties: [], events: [] };
    expect(f.rules.maxADay).toBe(2);
    expect(planProblems(f, plan)).toEqual(["English, 3-B goes to nobody, but Ravi Nair is still free for it."]);
  });

  it("a class goes to nobody rightly when Mr Nair's Monday is full with this plan's class and one from another leave, or with another leave's alone", () => {
    const handed = (periods: string) => [{ groupId: "English, 7-A", label: "English, 7-A", subjectId: "English", staffId: "Ravi Nair", name: "Ravi Nair", slots: at(periods) }];
    const f = (periods: string) => facts({ groups: [her("English, 3-A", "Mon 1"), her("English, 3-B", "Mon 2")], people: [person("Ravi Nair", { "English, 6-A": "Tue 5", "English, 7-A": periods })], handed: handed(periods) });
    const plan = (first: string | null): KeptPlan => ({ summary: "", groups: [{ group: "English, 3-A", staff: first, reason: "" }, { group: "English, 3-B", staff: null, reason: "" }], posts: [], papers: [], duties: [], events: [] });
    expect(planProblems(f("Mon 4"), plan("Ravi Nair"))).toEqual([]);
    expect(planProblems(f("Mon 4, Mon 5"), plan(null))).toEqual([]);
  });

  it("check 5: when nobody is free for 3-B, a plan that suggests a temporary teacher, hiring or sharing the class is refused; the school decides", () => {
    const wayOut = ["The plan suggests a temporary or outside teacher, or sharing one class between people. When nobody is free for a class, say only that; the school decides."];
    for (const said of [
      "3-B needs a temporary teacher from 4 January.",
      "Bring in a guest English teacher for 3-B.",
      "The school could hire someone for 3-B.",
      "Neha Rao and Ravi Nair could share the class.",
      "Split 3-B's class? The class can be split between two colleagues.",
      "Ravi Nair and Neha Rao can divide the periods.",
      "Neha Rao shares the class with Ravi Nair.",
      "Neha Rao could share the class with Mr Nair, two days each.",
      "Neha Rao shares the lessons with another colleague.",
      "Split the class among three colleagues.",
      "The class is shared by days.",
      "Split the class equally between Neha and Ravi.",
      "Split the class across Neha Rao and Ravi Nair.",
      "Divide the class with the other English teacher.",
      "The class can be split equally between the two.",
      "The class will be split between them.",
      "The class would be shared by the two colleagues.",
      "The class gets split between them.",
      "The periods can be divided between them.",
      "The lessons are shared across the two.",
      "Splits 3-B's English periods with Ravi Nair.",
      "The teaching of the class is divided between two colleagues.",
      "Splits the class into two groups, one with Neha Rao and one with Ravi Nair.",
    ])
      expect(planProblems(SCHOOL, { ...GOOD, summary: said }), said).toEqual(wayOut);
    for (const said of [
      "Nobody is free for English, 3-B, so the school decides what happens to its lessons.",
      "The new Class teacher shares the news with parents.",
      "Amit Verma is the best temporary Class teacher of 3-A because they see it most.",
      "The two classes go to different colleagues, so the work is shared.",
      "Meets 3-A's parents and shares class progress with them.",
      "Shares the class results with parents.",
      "Shares class news with the parents.",
      "Splits the class into groups for the science fair.",
      "The class is divided into four groups for the sports day.",
      "Shares the class's exam results with parents.",
      "Shares class test marks and the progress of each child.",
      "The news of the class is shared at the meeting.",
      "Shares the results with the class.",
      "Shares the class teacher's notes.",
      "The class is split equally into teams for the relay.",
      "Shares how the class is doing with parents.",
      "Her classes are split between Neha Rao and Ravi Nair.",
    ])
      expect(planProblems(SCHOOL, { ...GOOD, summary: said }), said).toEqual([]);
    // However it is put: the verb, the class, how, and between whom.
    for (const [what, start] of [["the class", "The class"], ["3-B's class", "3-B's class"], ["class 3-B", "Class 3-B"], ["her English periods", "Her English periods"], ["the lessons of 3-B", "The lessons of 3-B"]] as const)
      for (const how of ["", " equally", " evenly", " half and half"])
        for (const whom of ["", " between Neha and Ravi", " across the two", " with the other teacher", " with Ravi Nair", " week by week"])
          for (const line of [`Split ${what}${how}${whom}.`, `Dividing ${what}${how}${whom} would work.`, `Neha Rao can share ${what}${how}${whom}.`, ...["is", "can be", "will be", "would be", "could also be", "gets"].map((is) => `${start} ${is} split${how}${whom}.`)])
            expect(planProblems(SCHOOL, { ...GOOD, summary: line }), line).toEqual(wayOut);
    // The same in a line of a paper, a responsibility or an event.
    const said = "The two of them share the class.";
    expect(planProblems(SCHOOL, { ...GOOD, papers: [{ ...GOOD.papers[0]!, reason: said }] })).toEqual(wayOut);
    expect(planProblems(SCHOOL, { ...GOOD, duties: [{ ...GOOD.duties[0]!, reason: said }] })).toEqual(wayOut);
    const fair = { id: "e2", kind: "event" as const, name: "Science fair", startsOn: "2027-02-01", endsOn: "2027-02-01", marksDueOn: null, forLabels: [], groupIds: [] };
    expect(planProblems({ ...SCHOOL, events: [EXAMS, fair] }, { ...GOOD, events: [{ event: "e2", staff: "Amit Verma", what: said }] })).toEqual(wayOut);
    const day = { id: "e1", kind: "event" as const, name: "Guest teachers' day", startsOn: "2027-02-01", endsOn: "2027-02-01", marksDueOn: null, forLabels: [], groupIds: [] };
    expect(planProblems({ ...SCHOOL, events: [EXAMS, day] }, { ...GOOD, events: [{ event: "e1", staff: "Amit Verma", what: "Takes 3-A to the guest teachers' day." }] })).toEqual([]);
  });

  it("check 6: words that say or guess why she is away are refused, unless they are the school's own name for an event", () => {
    const why = ["The plan says or guesses why the teacher is away. Leave that out."];
    expect(planProblems(SCHOOL, { ...GOOD, summary: "While the teacher is on maternity leave, colleagues take both." })).toEqual(why);
    expect(planProblems(SCHOOL, { ...GOOD, posts: [{ ...GOOD.posts[0]!, reason: "The teacher is unwell." }] })).toEqual(why);
    const checkUp = { id: "e1", kind: "event" as const, name: "Medical check-up day", startsOn: "2027-02-01", endsOn: "2027-02-01", marksDueOn: null, forLabels: [], groupIds: [] };
    const f = { ...SCHOOL, events: [EXAMS, checkUp] };
    expect(planProblems(f, { ...GOOD, events: [{ event: "e1", staff: "Amit Verma", what: "Takes 3-A to the Medical check-up day." }] })).toEqual([]);
  });

  it("check 6: a colleague called Baby Thomas and a class called Hospitality are not guesses at why she is away, however the names are written", () => {
    const f = facts({
      groups: [her("Hospitality, 11-A", "Mon 1")],
      people: [person("Baby Thomas", { "Hospitality, 11-B": "Tue 5" })],
      events: [{ id: "e1", kind: "event", name: "Medical check-up day", startsOn: "2027-02-01", endsOn: "2027-02-01", marksDueOn: null, forLabels: [], groupIds: [] }],
    });
    const plan = (reason: string): KeptPlan => ({ summary: "", groups: [{ group: "Hospitality, 11-A", staff: "Baby Thomas", reason }], posts: [], papers: [], duties: [], events: [{ event: "e1", staff: "Baby Thomas", what: "Takes 11-A to the medical check-up." }] });
    expect(planProblems(f, plan("Baby Thomas teaches hospitality to 11-B already."))).toEqual([]);
    expect(planProblems(f, plan("The teacher is on medical leave."))).toEqual(["The plan says or guesses why the teacher is away. Leave that out."]);
    expect(planProblems(f, plan("The teacher is in hospital."))).toEqual(["The plan says or guesses why the teacher is away. Leave that out."]);
  });

  it("a class handed over to Mrs Rao counts in her extra periods a day: with one allowed, she is not listed for another on Monday", () => {
    const handed = [{ groupId: "English, 4-A", label: "English, 4-A", subjectId: "English", staffId: "Neha Rao", name: "Neha Rao", slots: at("Mon 4") }];
    const people = [person("Neha Rao", { "English, 4-A": "Mon 4" })];
    const plan: KeptPlan = { summary: "", groups: [{ group: "English, 3-A", staff: "Neha Rao", reason: "" }], posts: [], papers: [], duties: [], events: [] };
    const f = facts({ groups: [her("English, 3-A", "Mon 1")], people, handed, rules: { maxADay: 1, principal: "never", order: "knows_the_class" } });
    expect(planProblems(f, plan)).toEqual(["Neha Rao cannot take English, 3-A: only the people listed under it can."]);
    expect(planProblems({ ...f, rules: { ...f.rules, maxADay: 2 } }, plan)).toEqual([]);
    // Two more of hers on Monday are each allowed alone, and not together.
    const two = { ...f, rules: { ...f.rules, maxADay: 2 }, groups: [her("English, 3-A", "Mon 1"), her("English, 3-B", "Mon 2")] };
    expect(planProblems(two, { ...plan, groups: two.groups.map((g) => ({ group: g.groupId, staff: "Neha Rao", reason: "" })) })).toEqual([
      "Neha Rao is given 3 extra periods on Monday, with those handed over already; the most the school allows is 2.",
    ]);
  });

  it("check 6: a name of the school's lends its words only to that name, never to a sentence about her", () => {
    const why = ["The plan says or guesses why the teacher is away. Leave that out."];
    const named = (name: string) => ({ id: "e1", kind: "event" as const, name, startsOn: "2027-02-01", endsOn: "2027-02-01", marksDueOn: null, forLabels: [], groupIds: [] });
    const says = (event: string, summary: string, what = "") => planProblems({ ...SCHOOL, events: [EXAMS, named(event)], colleagues: [...SCHOOL.colleagues, person("Baby Thomas", { "English, 7-A": "Fri 5" })], duties: [{ id: "d1", label: "Sick room" }] }, { ...GOOD, summary, events: [{ event: "e1", staff: "Amit Verma", what }] });
    for (const guess of ["The teacher is away for medical treatment.", "The teacher is expecting a baby.", "The teacher is sick.", "The teacher is on medical leave.", "Away for the medical."]) expect(says("Visit to the Medical check-up day", guess), guess).toEqual(why);
    // A name that holds "sick leave" itself may be written, and "on sick leave" may still not.
    expect(says("Sick leave policy meeting", "Baby Thomas looks after the sick room.", "Goes to the Sick leave policy meeting in the teacher's place.")).toEqual([]);
    expect(says("Sick leave policy meeting", "The teacher is on sick leave.")).toEqual(why);
  });

  it("check 6: what is said of the Medical check-up day itself may speak of medical forms, and never of the teacher", () => {
    const why = ["The plan says or guesses why the teacher is away. Leave that out."];
    const day = { id: "e1", kind: "event" as const, name: "Medical check-up day", startsOn: "2027-02-01", endsOn: "2027-02-01", marksDueOn: null, forLabels: [], groupIds: [] };
    const says = (what: string, reason = "") => planProblems({ ...SCHOOL, events: [EXAMS, day] }, { ...GOOD, duties: [{ duty: "d1", staff: null, reason }], events: [{ event: "e1", staff: "Amit Verma", what }] });
    expect(says("Takes 3-A to the Medical check-up day and collects the medical forms.")).toEqual([]);
    expect(says("Collects the medical forms while Asha Sharma is away.")).toEqual([]);
    for (const guess of ["Goes in place of the teacher, who is on medical leave.", "Asha Sharma is away for medical treatment.", "Asha Sharma is away for a long medical treatment.", "Asha Sharma is unwell."]) expect(says(guess), guess).toEqual(why);
    // The event's words belong to its own line alone.
    expect(says("Takes 3-A there.", "Collects the medical forms.")).toEqual(why);
  });

  it("three Monday periods handed over before the school lowered its limit to two stop nobody from taking a class on Tuesday", () => {
    const f = facts({
      groups: [her("English, 4-A", "Tue 1")],
      people: [person("Ravi Nair", { "English, 6-A": "Mon 1, Mon 2, Mon 3" })],
      handed: [{ groupId: "English, 6-A", label: "English, 6-A", subjectId: "English", staffId: "Ravi Nair", name: "Ravi Nair", slots: at("Mon 1, Mon 2, Mon 3") }],
    });
    expect(f.rules.maxADay).toBe(2);
    expect(planProblems(f, { summary: "", groups: [{ group: "English, 4-A", staff: "Ravi Nair", reason: "" }], posts: [], papers: [], duties: [], events: [] })).toEqual([]);
  });

  it("the papers of a class handed over to someone now on leave may go to nobody, or to another English teacher", () => {
    const f = facts({
      groups: [],
      people: [NAIR],
      handed: [{ groupId: "English, 3-B", label: "English, 3-B", subjectId: "English", staffId: "Neha Rao", name: "Neha Rao", slots: at("Mon 2") }],
      events: [EXAMS],
    });
    const plan = (staff: string | null): KeptPlan => ({ summary: "", groups: [], posts: [], papers: [{ group: "English, 3-B", staff, reason: "" }], duties: [], events: [] });
    expect(planProblems(f, plan(null))).toEqual([]);
    expect(planProblems(f, plan("Ravi Nair"))).toEqual([]);
    expect(planProblems(f, plan("Neha Rao"))).not.toEqual([]);
  });

  it("the principal, whom the school allows only when nobody else can, is given a class only when no other English teacher is left for it", () => {
    const principal = person("Anil Kapoor", { "English, 12-A": "Sat 1" }, { isPrincipal: true });
    // Mr Nair is free for either class, and not for both: they are in the same period.
    const f = facts({ groups: [her("English, 3-A", "Mon 1"), her("English, 3-B", "Mon 1")], people: [NAIR, principal], rules: { maxADay: 2, principal: "last", order: "knows_the_class" } });
    const plan = (a: string | null, b: string | null): KeptPlan => ({ summary: "", groups: [{ group: "English, 3-A", staff: a, reason: "" }, { group: "English, 3-B", staff: b, reason: "" }], posts: [], papers: [], duties: [], events: [] });
    expect(planProblems(f, plan("Ravi Nair", "Anil Kapoor"))).toEqual([]);
    expect(planProblems(f, plan(null, "Anil Kapoor"))).toEqual([
      "English, 3-A goes to nobody, but Ravi Nair is still free for it.",
      "English, 3-B goes to the principal, but Ravi Nair is still free for it.",
    ]);
    expect(planProblems({ ...f, rules: { ...f.rules, principal: "never" } }, plan("Ravi Nair", "Anil Kapoor"))).toEqual(["Anil Kapoor cannot take English, 3-B: only the people listed under it can."]);
  });

  it("a plan may leave 3-B to nobody only when no English teacher is free for it once the rest is given: Mr Nair still is", () => {
    const nobody = withClass("English, 3-B", null);
    const left = { ...nobody, papers: [{ ...nobody.papers[0]!, staff: null }] };
    expect(planProblems(SCHOOL, left)).toEqual(["English, 3-B goes to nobody, but Ravi Nair is still free for it."]);
    // With one extra period a day allowed and 3-A on the same days, he is needed there: nobody is left for 3-B.
    const one: PlanFacts = { ...SCHOOL, rules: { ...SCHOOL.rules, maxADay: 1 } };
    expect(planProblems(one, { ...left, groups: [{ ...left.groups[0]!, staff: "Ravi Nair" }, left.groups[1]!] })).toEqual([]);
    // Kept, it stands though a colleague is back from leave since: no day passing makes a plan out of date.
    expect(planProblems(SCHOOL, left, { kept: true })).toEqual([]);
  });

  it("a class left out, answered twice or not hers, and a stand-in who can't be one, are each named", () => {
    expect(planProblems(SCHOOL, { ...GOOD, groups: [GOOD.groups[0]!, GOOD.groups[0]!, { group: "Hindi, 9-A", staff: null, reason: "" }] })).toEqual([
      "English, 3-A is answered twice.",
      'An answer names a class that is not on the list: "Hindi, 9-A".',
      "English, 3-B has no answer.",
    ]);
    // Mr Nair teaches 3-A nothing.
    expect(planProblems(SCHOOL, { ...GOOD, posts: [{ section: "3-A", staff: "Ravi Nair", reason: "" }] })).toEqual(["Ravi Nair cannot stand in as Class teacher of 3-A: only the people listed under it can."]);
    const two = facts({ groups: [], sections: ["3-A", "3-B"], people: [person("Amit Verma", { "Maths, 3-A": "Tue 7", "Maths, 3-B": "Tue 8" })] });
    expect(planProblems(two, { ...GOOD, groups: [], papers: [], duties: [], posts: ["3-A", "3-B"].map((section) => ({ section, staff: "Amit Verma", reason: "" })) })).toEqual(["Amit Verma stands in as Class teacher of two Sections."]);
  });
});

describe("the kept plan on the page and for Apply", () => {
  const left = { handed: [], groups: SCHOOL.groups, sections: SCHOOL.sections, colleagues: SCHOOL.colleagues, rules: SCHOOL.rules };

  it("reads back in the shape Apply uses, each with Rahat's reason, and the periods a week nobody is free for", () => {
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

  it("a class given to the principal while Mrs Rao was on leave stays the principal's once she is back", () => {
    const principal = person("Anil Kapoor", { "English, 12-A": "Sat 1" }, { isPrincipal: true });
    const rules = { maxADay: 2, principal: "last" as const, order: "knows_the_class" as const };
    const plan: KeptPlan = { summary: "", groups: [{ group: "English, 3-A", staff: "Anil Kapoor", reason: "" }], posts: [], papers: [], duties: [], events: [] };
    const away = facts({ groups: [E3A], people: [principal], rules });
    expect(planProblems(away, plan)).toEqual([]);
    expect(planFromKept(plan, facts({ groups: [E3A], people: [principal, RAO], rules }))?.groups[0]?.takenBy?.name).toBe("Anil Kapoor");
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

  // Whether it stops the plan is for the page to say: only when the plan gives them something (rahat-plan-read.test.ts).
  it("a colleague's new leave is named when they could have taken something of hers", () => {
    expect(planChanges(was, made({ away: ["Ravi Nair"] }))).toEqual({ stops: [], since: ["leave"] });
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
