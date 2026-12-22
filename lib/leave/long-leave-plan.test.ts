import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/settings/registry";
import { isLongLeave, itemsToApply, partlyFreeGroups, planInputs, planLongLeave, sameItems, slotKey, type HerGroup, type HerSection, type PlanColleague, type PlanSlot } from "./long-leave-plan";

// Mrs Sharma teaches English to 3-A (Monday and Wednesday, Period 1), 3-B
// (Monday Period 2) and 4-A (Tuesday Periods 3 and 4), and is 3-A's Class
// teacher. Her maternity leave runs from 1 December to 31 May.

const ENGLISH = "subj-english";
const MATHS = "subj-maths";
const slot = (weekday: number, periodId: string): PlanSlot => ({ weekday, periodId });

const GROUPS: HerGroup[] = [
  { groupId: "g-3a", label: "English, 3-A", subjectId: ENGLISH, sectionIds: ["s-3a"], slots: [slot(1, "p1"), slot(3, "p1")] },
  { groupId: "g-3b", label: "English, 3-B", subjectId: ENGLISH, sectionIds: ["s-3b"], slots: [slot(1, "p2")] },
  { groupId: "g-4a", label: "English, 4-A", subjectId: ENGLISH, sectionIds: ["s-4a"], slots: [slot(2, "p3"), slot(2, "p4")] },
];

function colleague(over: Partial<PlanColleague> & Pick<PlanColleague, "staffId" | "name">): PlanColleague {
  return {
    isPrincipal: false,
    busy: new Set(),
    sections: new Set(),
    subjects: new Set(),
    periodsInSection: new Map(),
    classTeacherOf: new Set(),
    coversThisMonth: 0,
    ...over,
  };
}

const RULES = { maxADay: 2, principal: "never" as const, order: "knows_the_class" as const };

describe("the plan for a long leave", () => {
  it("is made, at a school that sets nothing, for a leave of 15 days or more, as before (longer than two weeks)", () => {
    expect(isLongLeave("2026-12-01", "2026-12-14", DEFAULT_SETTINGS.longLeavePlanDays)).toBe(false);
    expect(isLongLeave("2026-12-01", "2026-12-15", DEFAULT_SETTINGS.longLeavePlanDays)).toBe(true);
    expect(isLongLeave("2026-12-01", "2027-05-31", DEFAULT_SETTINGS.longLeavePlanDays)).toBe(true);
  });

  it("is made for Mrs Sharma's 12-day leave, Tuesday 1 to Saturday 12 December, once Mrs Rao sets a plan from 10 days, and not with the usual 15", () => {
    expect(isLongLeave("2026-12-01", "2026-12-12", 10)).toBe(true);
    expect(isLongLeave("2026-12-01", "2026-12-12", 15)).toBe(false);
    expect(isLongLeave("2026-12-01", "2026-12-09", 10)).toBe(false);
    expect(isLongLeave("2026-12-01", "2026-12-10", 10)).toBe(true);
  });

  it("gives each group to someone free in all its periods who knows the subject and the Section first, then the subject, then the Section", () => {
    const verma = colleague({ staffId: "verma", name: "Amit Verma", subjects: new Set([ENGLISH]), sections: new Set(["s-3a"]) });
    const rao = colleague({ staffId: "rao", name: "Neha Rao", subjects: new Set([ENGLISH]) });
    const das = colleague({ staffId: "das", name: "Sunil Das", subjects: new Set([MATHS]), sections: new Set(["s-4a"]) });
    const plan = planLongLeave(GROUPS, [], [verma, rao, das], RULES);
    expect(plan.groups).toEqual([
      // 3-A and 4-A (two periods each) are planned before 3-B: Verma knows 3-A's Section too.
      { groupId: "g-3a", label: "English, 3-A", periodsAWeek: 2, takenBy: { staffId: "verma", name: "Amit Verma", knows: "subject_and_section" } },
      // Then both have two periods from this plan, and the tie goes by name.
      { groupId: "g-3b", label: "English, 3-B", periodsAWeek: 1, takenBy: { staffId: "verma", name: "Amit Verma", knows: "subject" } },
      // Verma already had two periods from this plan; Rao had none.
      { groupId: "g-4a", label: "English, 4-A", periodsAWeek: 2, takenBy: { staffId: "rao", name: "Neha Rao", knows: "subject" } },
    ]);
    expect(plan.periodsLeft).toBe(0);
  });

  it("takes nobody busy in one of the group's periods, nor anyone who knows neither its subject nor its Section, and counts what is left", () => {
    const busy = colleague({ staffId: "verma", name: "Amit Verma", subjects: new Set([ENGLISH]), busy: new Set([slotKey(slot(3, "p1"))]) });
    const stranger = colleague({ staffId: "das", name: "Sunil Das", subjects: new Set([MATHS]) });
    const plan = planLongLeave(GROUPS, [], [busy, stranger], RULES);
    expect(plan.groups.find((g) => g.groupId === "g-3a")?.takenBy).toBeNull();
    expect(plan.groups.find((g) => g.groupId === "g-3b")?.takenBy?.staffId).toBe("verma");
    expect(plan.groups.find((g) => g.groupId === "g-4a")?.takenBy?.staffId).toBe("verma");
    expect(plan.periodsLeft).toBe(2);
  });

  it("never puts one person in two places, nor gives anyone more extra periods in a day than the school's covers a day", () => {
    // Two groups in the same period: one person can take only one of them.
    const clash: HerGroup[] = [
      { groupId: "a", label: "English, 5-A", subjectId: ENGLISH, sectionIds: ["s-5a"], slots: [slot(4, "p1")] },
      { groupId: "b", label: "English, 5-B", subjectId: ENGLISH, sectionIds: ["s-5b"], slots: [slot(4, "p1")] },
    ];
    const one = colleague({ staffId: "rao", name: "Neha Rao", subjects: new Set([ENGLISH]) });
    expect(planLongLeave(clash, [], [one], RULES).groups.map((g) => g.takenBy?.staffId ?? null)).toEqual(["rao", null]);
    // Three periods on a Tuesday is more than two a day.
    const tuesday: HerGroup[] = [{ groupId: "t", label: "English, 6-A", subjectId: ENGLISH, sectionIds: ["s-6a"], slots: [slot(2, "p1"), slot(2, "p2"), slot(2, "p3")] }];
    expect(planLongLeave(tuesday, [], [one], RULES).groups[0]!.takenBy).toBeNull();
    expect(planLongLeave(tuesday, [], [one], { ...RULES, maxADay: 3 }).groups[0]!.takenBy?.staffId).toBe("rao");
  });

  it("plans the group with the most periods first, and puts fewer covers this month before more", () => {
    const busyMonth = colleague({ staffId: "verma", name: "Amit Verma", subjects: new Set([ENGLISH]), coversThisMonth: 4 });
    const quiet = colleague({ staffId: "rao", name: "Neha Rao", subjects: new Set([ENGLISH]), coversThisMonth: 1 });
    const plan = planLongLeave(GROUPS, [], [busyMonth, quiet], RULES);
    // 3-A and 4-A have two periods each and come first: Rao (1 cover) takes 3-A, then Rao has 3 against Verma's 4, so takes 4-A too.
    expect(plan.groups.map((g) => [g.groupId, g.takenBy?.staffId])).toEqual([
      ["g-3a", "rao"],
      ["g-3b", "verma"],
      ["g-4a", "rao"],
    ]);
  });

  it("puts the fewest extra periods and covers first when the school's cover order says so", () => {
    const knows = colleague({ staffId: "rao", name: "Neha Rao", subjects: new Set([ENGLISH]), sections: new Set(["s-3a"]), coversThisMonth: 9 });
    const quiet = colleague({ staffId: "iyer", name: "Ravi Iyer", sections: new Set(["s-3a"]), coversThisMonth: 0 });
    const one = GROUPS.slice(0, 1);
    expect(planLongLeave(one, [], [knows, quiet], RULES).groups[0]!.takenBy?.staffId).toBe("rao");
    expect(planLongLeave(one, [], [knows, quiet], { ...RULES, order: "fewest_covers" }).groups[0]!.takenBy).toEqual({ staffId: "iyer", name: "Ravi Iyer", knows: "section" });
  });

  it("suggests the principal never, or only when nobody else can, as the school chose", () => {
    const head = colleague({ staffId: "head", name: "Principal", isPrincipal: true, subjects: new Set([ENGLISH]) });
    expect(planLongLeave(GROUPS, [], [head], RULES).groups.every((g) => g.takenBy === null)).toBe(true);
    expect(planLongLeave(GROUPS, [], [head], { ...RULES, principal: "last" }).groups[0]!.takenBy?.staffId).toBe("head");
    const other = colleague({ staffId: "rao", name: "Neha Rao", subjects: new Set([ENGLISH]) });
    expect(planLongLeave(GROUPS.slice(0, 1), [], [head, other], { ...RULES, principal: "last" }).groups[0]!.takenBy?.staffId).toBe("rao");
  });

  it("says a class nobody can take whole is free in part when a colleague could take some of its periods, by themselves or between two", () => {
    const [g3a] = GROUPS as [HerGroup];
    const rao = colleague({ staffId: "rao", name: "Neha Rao", subjects: new Set([ENGLISH]), busy: new Set(["3:p1"]) });
    const nair = colleague({ staffId: "nair", name: "Ravi Nair", subjects: new Set([ENGLISH]), busy: new Set(["1:p1"]) });
    const part = (people: PlanColleague[], options = {}, groups: HerGroup[] = [g3a], rules: Parameters<typeof partlyFreeGroups>[3] = RULES) => partlyFreeGroups(planLongLeave(groups, [], people, rules), groups, people, rules, options);
    expect(part([rao, nair])).toEqual(["g-3a"]);
    expect(part([rao])).toEqual(["g-3a"]);
    // Someone takes it whole, or nobody is free in any of it, or whoever is free doesn't know it.
    expect(part([colleague({ ...rao, busy: new Set() })])).toEqual([]);
    expect(part([colleague({ ...rao, busy: new Set(["1:p1", "3:p1"]) })])).toEqual([]);
    expect(part([colleague({ ...rao, subjects: new Set() })])).toEqual([]);
    // Rahat's own plan counts only those who teach the subject, and what was handed over before.
    const section = colleague({ ...rao, subjects: new Set(), sections: new Set(["s-3a"]) });
    expect(part([section])).toEqual(["g-3a"]);
    expect(part([section], { subjectOnly: true })).toEqual([]);
    expect(part([rao], { already: new Map([["rao", new Map([[1, 2]])]]) })).toEqual([]);
    // What this plan gives them already counts: 4-A's two Tuesday periods leave nothing of Tuesday for another class.
    const tuesday: HerGroup = { groupId: "g-5a", label: "English, 5-A", subjectId: ENGLISH, sectionIds: ["s-5a"], slots: [slot(2, "p5")] };
    expect(part([colleague({ ...rao, busy: new Set() })], {}, [GROUPS[2]!, tuesday])).toEqual([]);
    // The principal only where the school lets Rahat suggest them.
    const principal = colleague({ ...rao, isPrincipal: true });
    expect(part([principal])).toEqual([]);
    expect(part([principal], {}, [g3a], { ...RULES, principal: "last" })).toEqual(["g-3a"]);
  });

  it("never says it of a class a colleague could take whole: the plan had a reason of its own to give it to nobody", () => {
    const nair = colleague({ staffId: "nair", name: "Ravi Nair", subjects: new Set([ENGLISH]) });
    const rao = colleague({ staffId: "rao", name: "Neha Rao", subjects: new Set([ENGLISH]), busy: new Set(["1:p1"]) });
    const nobody = { groups: [{ groupId: "g-3a", label: "English, 3-A", periodsAWeek: 2, takenBy: null }] };
    expect(partlyFreeGroups(nobody, [GROUPS[0]!], [nair, rao], RULES)).toEqual([]);
  });

  it("stands in whoever teaches the Section the most and is Class teacher of nothing else, never the principal", () => {
    const sections: HerSection[] = [{ sectionId: "s-3a", label: "3-A" }];
    const most = colleague({ staffId: "verma", name: "Amit Verma", periodsInSection: new Map([["s-3a", 6]]) });
    const some = colleague({ staffId: "rao", name: "Neha Rao", periodsInSection: new Map([["s-3a", 2]]) });
    const already = colleague({ staffId: "gupta", name: "Ritu Gupta", periodsInSection: new Map([["s-3a", 9]]), classTeacherOf: new Set(["s-3b"]) });
    const head = colleague({ staffId: "head", name: "Principal", isPrincipal: true, periodsInSection: new Map([["s-3a", 8]]) });
    expect(planLongLeave([], sections, [most, some, already, head], RULES).classTeacher).toEqual([
      { sectionId: "s-3a", label: "3-A", standIn: { staffId: "verma", name: "Amit Verma", periodsAWeek: 6 } },
    ]);
    const nobody = colleague({ staffId: "das", name: "Sunil Das" });
    expect(planLongLeave([], sections, [nobody, head], RULES).classTeacher[0]!.standIn).toBeNull();
  });

  it("stands one person in for one Section only", () => {
    const sections: HerSection[] = [
      { sectionId: "s-3a", label: "3-A" },
      { sectionId: "s-3b", label: "3-B" },
    ];
    const verma = colleague({ staffId: "verma", name: "Amit Verma", periodsInSection: new Map([["s-3a", 6], ["s-3b", 6]]) });
    const rao = colleague({ staffId: "rao", name: "Neha Rao", periodsInSection: new Map([["s-3b", 1]]) });
    expect(planLongLeave([], sections, [verma, rao], RULES).classTeacher.map((c) => c.standIn?.staffId ?? null)).toEqual(["verma", "rao"]);
  });
});

describe("what the plan is made from", () => {
  const lesson = (id: string, staffId: string, groupId: string, weekday: number, periodId: string, validFrom = "2026-04-01", validTo: string | null = null) => ({
    id,
    staffId,
    groupId,
    weekday,
    periodId,
    roomId: null,
    validFrom,
    validTo,
  });
  const base = {
    staffId: "sharma",
    startsOn: "2026-12-01",
    endsOn: "2027-03-31",
    groups: [
      { id: "g-3a", subjectId: ENGLISH, sectionIds: ["s-3a"], closedOn: null },
      { id: "g-4a", subjectId: ENGLISH, sectionIds: ["s-4a"], closedOn: null },
      { id: "g-m3a", subjectId: MATHS, sectionIds: ["s-3a"], closedOn: null },
      { id: "g-old", subjectId: ENGLISH, sectionIds: ["s-5a"], closedOn: "2026-11-30" },
    ],
    groupLabels: { "g-3a": "English, 3-A", "g-4a": "English, 4-A", "g-m3a": "Maths, 3-A", "g-old": "English, 5-A" },
    sectionLabels: { "s-3a": "3-A", "s-4a": "4-A", "s-5a": "5-A" },
    staff: [
      { id: "sharma", name: "Asha Sharma", isAdmin: false, isPrincipal: false, leftOn: null },
      { id: "verma", name: "Amit Verma", isAdmin: false, isPrincipal: false, leftOn: null },
      { id: "admin", name: "Office", isAdmin: true, isPrincipal: false, leftOn: null },
      { id: "leaving", name: "Kiran Joshi", isAdmin: false, isPrincipal: false, leftOn: "2027-01-31" },
      { id: "away", name: "Ravi Nair", isAdmin: false, isPrincipal: false, leftOn: null },
    ],
    classTeachers: [
      { staffId: "sharma", sectionId: "s-3a" },
      { staffId: "verma", sectionId: "s-4a" },
    ],
    away: new Set(["away"]),
    coversThisMonth: new Map([["verma", 3]]),
  };

  it("takes her groups with the periods of her week, and the Sections she is Class teacher of", () => {
    const got = planInputs({
      ...base,
      lessons: [
        lesson("l1", "sharma", "g-3a", 1, "p1"),
        lesson("l2", "sharma", "g-3a", 3, "p1"),
        // The same period again, from a later version of the timetable, is still one period of her week.
        lesson("l3", "sharma", "g-3a", 3, "p1", "2027-01-01"),
        // Ended before her leave began; a group closed by her first day; a lesson that starts after it ends.
        lesson("l4", "sharma", "g-4a", 2, "p1", "2026-04-01", "2026-11-30"),
        lesson("l5", "sharma", "g-old", 2, "p2"),
        lesson("l6", "sharma", "g-4a", 2, "p3", "2027-04-01"),
      ],
    });
    expect(got.groups).toEqual([{ groupId: "g-3a", label: "English, 3-A", subjectId: ENGLISH, sectionIds: ["s-3a"], slots: [slot(1, "p1"), slot(3, "p1")] }]);
    expect(got.sections).toEqual([{ sectionId: "s-3a", label: "3-A" }]);
  });

  it("offers colleagues at work through all of it, with what they teach, where, and their covers this month", () => {
    const got = planInputs({
      ...base,
      lessons: [lesson("l1", "verma", "g-m3a", 1, "p2"), lesson("l2", "verma", "g-m3a", 2, "p2"), lesson("l3", "verma", "g-4a", 4, "p1")],
    });
    // Not her, not the admin's account, not someone leaving before her last day, not someone on leave themselves.
    expect(got.colleagues.map((c) => c.staffId)).toEqual(["verma"]);
    const verma = got.colleagues[0]!;
    expect([...verma.busy]).toEqual(["1:p2", "2:p2", "4:p1"]);
    expect([...verma.subjects].sort()).toEqual([ENGLISH, MATHS].sort());
    expect([...verma.sections].sort()).toEqual(["s-3a", "s-4a"]);
    expect(verma.periodsInSection.get("s-3a")).toBe(2);
    expect([...verma.classTeacherOf]).toEqual(["s-4a"]);
    expect(verma.coversThisMonth).toBe(3);
  });
});

describe("what one press of Apply hands over", () => {
  const plan = {
    groups: [
      { groupId: "g-3a", label: "English, 3-A", periodsAWeek: 2, takenBy: { staffId: "rao", name: "Mrs Rao", knows: "subject" as const } },
      { groupId: "g-3b", label: "English, 3-B", periodsAWeek: 1, takenBy: null },
      { groupId: "g-9a", label: "English, 9-A", periodsAWeek: 2, takenBy: { staffId: "khan", name: "Mr Khan", knows: "subject" as const } },
    ],
    classTeacher: [
      { sectionId: "s-3a", label: "3-A", standIn: { staffId: "gupta", name: "Mrs Gupta", periodsAWeek: 6 } },
      { sectionId: "s-9a", label: "9-A", standIn: { staffId: "verma", name: "Mr Verma", periodsAWeek: 4 } },
    ],
  };
  const sections = { "g-3a": ["s-3a"], "g-3b": ["s-3b"], "g-9a": ["s-9a"] };

  it("keeps to the Sections the person arranges, and to groups and posts with someone", () => {
    expect(itemsToApply(plan, sections, new Set(["s-3a", "s-3b"]))).toEqual({
      groups: [{ group: "g-3a", staff: "rao" }],
      posts: [{ section: "s-3a", staff: "gupta" }],
      othersLeft: true,
    });
    expect(itemsToApply(plan, sections, new Set(["s-3a", "s-3b", "s-9a"]))).toEqual({
      groups: [
        { group: "g-3a", staff: "rao" },
        { group: "g-9a", staff: "khan" },
      ],
      posts: [
        { section: "s-3a", staff: "gupta" },
        { section: "s-9a", staff: "verma" },
      ],
      othersLeft: false,
    });
    expect(itemsToApply(plan, sections, new Set())).toEqual({ groups: [], posts: [], othersLeft: true });
  });

  it("compares two presses by what goes to whom, in any order", () => {
    const a = { groups: [{ group: "g-3a", staff: "rao" }, { group: "g-9a", staff: "khan" }], posts: [{ section: "s-3a", staff: "gupta" }] };
    expect(sameItems(a, { groups: [...a.groups].reverse(), posts: a.posts })).toBe(true);
    expect(sameItems(a, { groups: [{ group: "g-3a", staff: "khan" }, { group: "g-9a", staff: "rao" }], posts: a.posts })).toBe(false);
    expect(sameItems(a, { groups: a.groups, posts: [] })).toBe(false);
  });
});
