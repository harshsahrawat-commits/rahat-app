import { describe, expect, it } from "vitest";
import type { DayGroup, DayLesson } from "@/lib/timetable/cover-day";
import { classTeachersForPlan, handoverDay, lessonsLeftToPlan, hireWords, noticeItems, noticePlan, sameNoticeItems, whatIsLeft, type NoticeTimetable } from "./notice-plan";

// Mrs Gupta gives notice on Monday 2 November for a last day of Thursday
// 31 December, so her classes are handed over from Friday 1 January 2027
// (docs/leaving-plan.md, Part 3 and check 2). She teaches Hindi to 6-A, 6-B,
// 6-C, 7-A and 7-B, six periods a week each (30 in all), and is Class teacher
// of 6-B. Mr Verma and Mrs Iyer also teach Hindi; Mr Das teaches Maths.
//
//   Mrs Gupta  6-A in Period 1, 6-B in 2, 6-C in 3, 7-A in 4, 7-B in 5, Monday to Saturday.
//   Mr Verma   26 periods: 8-B in 2, 9-A in 4, 9-B in 5, 10-A in 7 every day; 8-A on Tuesday in 3 and Monday in 8.
//              Free in Period 1 all week, and in Period 3 except on Tuesday.
//   Mrs Iyer   24 periods: 10-B in 1, 11-A in 2, 11-B in 3, 12-A in 5 every day. Free in Period 4 all week.
//   Mr Das     Maths for 6-B on Monday in Period 6; free in every Hindi period.

const HINDI = "subj-hindi";
const MATHS = "subj-maths";
const PERIODS = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"];
const WEEK = [1, 2, 3, 4, 5, 6];

const SECTIONS = ["6-A", "6-B", "6-C", "7-A", "7-B", "8-A", "8-B", "9-A", "9-B", "10-A", "10-B", "11-A", "11-B", "12-A"];
const sectionId = (label: string) => `s-${label}`;

const group = (subjectId: string, section: string): DayGroup => ({ id: `g-${subjectId}-${section}`, subjectId, sectionIds: [sectionId(section)], closedOn: null });
const GROUPS: DayGroup[] = [...SECTIONS.map((sec) => group(HINDI, sec)), group(MATHS, "6-B"), group(MATHS, "8-A")];
const hindi = (section: string) => `g-${HINDI}-${section}`;

let n = 0;
const lesson = (staffId: string, groupId: string, weekday: number, periodId: string, roomId: string | null = null): DayLesson => ({
  id: `l${++n}`,
  periodId,
  weekday,
  groupId,
  staffId,
  roomId,
  validFrom: "2026-04-01",
  validTo: null,
});
const everyDay = (staffId: string, groupId: string, periodId: string) => WEEK.map((w) => lesson(staffId, groupId, w, periodId));

const VERMA_8A_TUESDAY = lesson("verma", hindi("8-A"), 2, "p3", "room-8a");
const LESSONS: DayLesson[] = [
  ...everyDay("gupta", hindi("6-A"), "p1"),
  ...everyDay("gupta", hindi("6-B"), "p2"),
  ...everyDay("gupta", hindi("6-C"), "p3"),
  ...everyDay("gupta", hindi("7-A"), "p4"),
  ...everyDay("gupta", hindi("7-B"), "p5"),
  ...everyDay("verma", hindi("8-B"), "p2"),
  ...everyDay("verma", hindi("9-A"), "p4"),
  ...everyDay("verma", hindi("9-B"), "p5"),
  ...everyDay("verma", hindi("10-A"), "p7"),
  VERMA_8A_TUESDAY,
  lesson("verma", hindi("8-A"), 1, "p8"),
  ...everyDay("iyer", hindi("10-B"), "p1"),
  ...everyDay("iyer", hindi("11-A"), "p2"),
  ...everyDay("iyer", hindi("11-B"), "p3"),
  ...everyDay("iyer", hindi("12-A"), "p5"),
  lesson("das", `g-${MATHS}-6-B`, 1, "p6"),
];

const STAFF = [
  { id: "gupta", name: "Mrs Gupta", isAdmin: false, isPrincipal: false, leftOn: "2026-12-31" },
  { id: "verma", name: "Mr Verma", isAdmin: false, isPrincipal: false, leftOn: null },
  { id: "iyer", name: "Mrs Iyer", isAdmin: false, isPrincipal: false, leftOn: null },
  { id: "das", name: "Mr Das", isAdmin: false, isPrincipal: false, leftOn: null },
  { id: "admin", name: "School admin", isAdmin: true, isPrincipal: false, leftOn: null },
];

function timetable(over: Partial<NoticeTimetable> = {}): NoticeTimetable {
  return {
    staffId: "gupta",
    handoverOn: "2027-01-01",
    sessionEndsOn: "2027-03-31",
    periods: PERIODS,
    lessons: LESSONS,
    groups: GROUPS,
    groupLabels: Object.fromEntries(GROUPS.map((g) => [g.id, `${g.subjectId === HINDI ? "Hindi" : "Maths"}, ${g.sectionIds[0]!.slice(2)}`])),
    sectionLabels: Object.fromEntries(SECTIONS.map((sec) => [sectionId(sec), sec])),
    subjectNames: { [HINDI]: "Hindi", [MATHS]: "Maths" },
    staff: STAFF,
    // On her last day: hers is 6-B; Mr Verma's 8-A, Mrs Iyer's 10-B and Mr Das's 9-A.
    classTeachers: [
      { staffId: "gupta", sectionId: sectionId("6-B") },
      { staffId: "verma", sectionId: sectionId("8-A") },
      { staffId: "iyer", sectionId: sectionId("10-B") },
      { staffId: "das", sectionId: sectionId("9-A") },
    ],
    coversThisMonth: new Map(),
    ...over,
  };
}

const RULES = { maxADay: 2, principal: "never" as const, order: "knows_the_class" as const };

describe("the plan for the notice period: Mrs Gupta's classes after her last day", () => {
  it("From Monday 2 November, the admin sees which of Mrs Gupta's five Hindi Sections Mr Verma and Mrs Iyer can take in their free periods", () => {
    const plan = noticePlan(timetable(), RULES);
    expect(plan.handoverOn).toBe("2027-01-01");
    expect(plan.groups.map((g) => [g.label, g.periodsAWeek, g.takenBy?.name ?? null])).toEqual([
      ["Hindi, 6-A", 6, "Mr Verma"],
      ["Hindi, 6-B", 6, null],
      ["Hindi, 6-C", 6, null],
      ["Hindi, 7-A", 6, "Mrs Iyer"],
      ["Hindi, 7-B", 6, null],
    ]);
    // What each one's week would become: "Mr Verma: 26 to 32 periods", and 38 with the swap below.
    expect(plan.weeks).toEqual([
      { staffId: "verma", name: "Mr Verma", periodsNow: 26, periodsWithPlan: 32, periodsWithSwaps: 38 },
      { staffId: "iyer", name: "Mrs Iyer", periodsNow: 24, periodsWithPlan: 30, periodsWithSwaps: 30 },
    ]);
  });

  it("From Monday 2 November, the admin sees any one- or two-lesson swap that would let them take more", () => {
    const plan = noticePlan(timetable(), RULES);
    const sixC = plan.groups.find((g) => g.groupId === hindi("6-C"))!;
    // "Move Mr Verma's 8-A Hindi on Tuesday from period 3 to period 6, so he can take 6-C."
    expect(sixC.swap).toEqual({
      staffId: "verma",
      name: "Mr Verma",
      moves: [{ lessonId: VERMA_8A_TUESDAY.id, groupId: hindi("8-A"), label: "Hindi, 8-A", weekday: 2, fromPeriodId: "p3", toWeekday: 2, toPeriodId: "p6" }],
    });
    // 6-B and 7-B clash with both of them in all six periods: no swap of one or two lessons frees them.
    expect(plan.groups.find((g) => g.groupId === hindi("6-B"))!.swap).toBeNull();
    expect(plan.groups.find((g) => g.groupId === hindi("7-B"))!.swap).toBeNull();
  });

  it("From Monday 2 November, the admin sees how many periods are left for a new Hindi teacher", () => {
    const plan = noticePlan(timetable(), RULES);
    expect(plan.periodsLeft).toBe(18);
    const left = whatIsLeft(plan, new Set([hindi("6-C")]));
    expect(left.periods).toBe(12);
    expect(hireWords(plan, left)).toBe("A Hindi teacher for 6-B and 7-B, 12 periods a week, Class teacher of 6-B, from Friday 1 January.");
    // Without the swap, 6-C is the new teacher's too.
    expect(hireWords(plan, whatIsLeft(plan, new Set()))).toBe("A Hindi teacher for 6-B, 6-C and 7-B, 18 periods a week, Class teacher of 6-B, from Friday 1 January.");
  });

  it("No lesson of theirs moves unless the admin approves that swap: the plan only proposes, and what is left counts only the swaps approved", () => {
    const plan = noticePlan(timetable(), RULES);
    // The swap is offered beside 6-C, never folded into who takes it.
    expect(plan.groups.find((g) => g.groupId === hindi("6-C"))!.takenBy).toBeNull();
    // A swap the admin did not approve leaves 6-C with the new teacher.
    expect(whatIsLeft(plan, new Set()).groupIds).toEqual([hindi("6-B"), hindi("6-C"), hindi("7-B")]);
  });

  it("offers her classes only to colleagues who already teach Hindi: Mr Das, who teaches 6-B Maths, takes none", () => {
    const plan = noticePlan(timetable(), RULES);
    expect(plan.groups.some((g) => g.takenBy?.staffId === "das" || g.swap?.staffId === "das")).toBe(false);
  });

  it("offers nothing to a colleague with a last day of their own", () => {
    const staff = STAFF.map((s) => (s.id === "iyer" ? { ...s, leftOn: "2027-02-28" } : s));
    const plan = noticePlan(timetable({ staff }), RULES);
    expect(plan.groups.find((g) => g.groupId === hindi("7-A"))!.takenBy).toBeNull();
    expect(plan.weeks.map((w) => w.staffId)).toEqual(["verma"]);
  });

  it("proposes who becomes 6-B's Class teacher: whoever teaches 6-B the most and is Class teacher of no other Section", () => {
    expect(noticePlan(timetable(), RULES).nextClassTeacher).toEqual([{ sectionId: sectionId("6-B"), label: "6-B", standIn: null }]);
    // Mr Das, Class teacher of no Section, teaches 6-B one period of Maths.
    const classTeachers = timetable().classTeachers.filter((c) => c.staffId !== "das");
    const plan = noticePlan(timetable({ classTeachers }), RULES);
    expect(plan.nextClassTeacher).toEqual([{ sectionId: sectionId("6-B"), label: "6-B", standIn: { staffId: "das", name: "Mr Das", periodsAWeek: 1 } }]);
    expect(hireWords(plan, whatIsLeft(plan, new Set([hindi("6-C")]), new Set([sectionId("6-B")])))).toBe(
      "A Hindi teacher for 6-B and 7-B, 12 periods a week, from Friday 1 January.",
    );
  });

  it("moves a lesson in a swap only to a period where the colleague, the lesson's Section and its room are all free", () => {
    // 8-A has Maths on Tuesday in Period 6, and Room 8-A holds another class in Period 8: no period is left that day,
    // so the lesson goes to the first free period of another day: Monday's Period 6 (Period 3 that day is 6-C's own).
    const blocked = [lesson("das", `g-${MATHS}-8-A`, 2, "p6"), lesson("das", `g-${MATHS}-6-B`, 2, "p8", "room-8a")];
    const plan = noticePlan(timetable({ lessons: [...LESSONS, ...blocked] }), RULES);
    expect(plan.groups.find((g) => g.groupId === hindi("6-C"))!.swap?.moves).toEqual([
      { lessonId: VERMA_8A_TUESDAY.id, groupId: hindi("8-A"), label: "Hindi, 8-A", weekday: 2, fromPeriodId: "p3", toWeekday: 1, toPeriodId: "p6" },
    ]);
  });

  it("proposes no swap that would move three of a colleague's lessons", () => {
    const more = [lesson("verma", hindi("8-A"), 3, "p3"), lesson("verma", hindi("8-A"), 4, "p3")];
    const plan = noticePlan(timetable({ lessons: [...LESSONS, ...more] }), RULES);
    expect(plan.groups.find((g) => g.groupId === hindi("6-C"))!.swap).toBeNull();
  });

  it("counts only the periods each colleague teaches in the week, not a day's substitution", () => {
    // Mr Verma is booked once, on a free Saturday period: it is not one of his periods a week.
    const free = noticePlan(timetable({}), RULES).weeks;
    const withBooking = noticePlan(timetable({ booked: [{ staffId: "verma", weekday: 6, periodId: "p8" }] }), RULES).weeks;
    expect(withBooking.find((w) => w.staffId === "verma")?.periodsNow).toBe(free.find((w) => w.staffId === "verma")?.periodsNow);
  });

  it("does not give Mr Verma 6-A when he is already booked as a substitute in Monday's Period 1 on 11 January", () => {
    const plan = noticePlan(timetable({ booked: [{ staffId: "verma", weekday: 1, periodId: "p1" }] }), RULES);
    const sixA = plan.groups.find((g) => g.groupId === hindi("6-A"))!;
    expect(sixA.takenBy).toBeNull();
    // A substitution is not a lesson of his that a swap could move.
    expect(sixA.swap).toBeNull();
  });

  it("proposes no swap that moves a lesson of Mr Verma's that only begins after the handover day", () => {
    const later = { ...VERMA_8A_TUESDAY, validFrom: "2027-01-04" };
    const plan = noticePlan(timetable({ lessons: LESSONS.map((l) => (l.id === VERMA_8A_TUESDAY.id ? later : l)) }), RULES);
    expect(plan.groups.find((g) => g.groupId === hindi("6-C"))!.swap).toBeNull();
  });

  it("offers nothing to a colleague who joins the school after the handover day", () => {
    const staff = STAFF.map((p) => (p.id === "iyer" ? { ...p, joinedOn: "2027-01-04" } : p));
    const plan = noticePlan(timetable({ staff }), RULES);
    expect(plan.groups.some((g) => g.takenBy?.staffId === "iyer" || g.swap?.staffId === "iyer")).toBe(false);
  });

  // Mrs Rao teaches Hindi too, in Periods 1, 2, 4 and 5 every day and in Period 3 on Tuesday only, so
  // she, like Mr Verma, could take 6-C by moving one lesson. She is given nothing else by the plan.
  const raoLessons = (staffId: string) => [
    ...everyDay(staffId, hindi("12-A"), "p1"),
    ...everyDay(staffId, hindi("12-A"), "p2"),
    ...everyDay(staffId, hindi("10-B"), "p4"),
    ...everyDay(staffId, hindi("11-A"), "p5"),
    lesson(staffId, hindi("12-A"), 2, "p3"),
  ];

  it("offers a swap to the principal only when no other colleague could take the class that way, when the school puts the principal last", () => {
    const staff = [...STAFF, { id: "rao", name: "Mrs Rao", isAdmin: false, isPrincipal: true, leftOn: null }];
    const plan = noticePlan(timetable({ staff, lessons: [...LESSONS, ...raoLessons("rao")] }), { ...RULES, principal: "last" });
    // Mr Verma already takes 6-A and Mrs Rao nothing, yet the swap for 6-C is still Mr Verma's.
    expect(plan.groups.find((g) => g.groupId === hindi("6-C"))!.swap?.staffId).toBe("verma");
    // With Mr Verma gone, the principal's swap is the only one left.
    const alone = noticePlan(
      timetable({ staff: staff.filter((p) => p.id !== "verma"), lessons: [...LESSONS.filter((l) => l.staffId !== "verma"), ...raoLessons("rao")] }),
      { ...RULES, principal: "last" },
    );
    expect(alone.groups.find((g) => g.groupId === hindi("6-C"))!.swap?.staffId).toBe("rao");
  });

  it("chooses between two equal swaps by the school's substitution order: who knows the class first, or who has had the fewest substitutions first", () => {
    // Mr Khan teaches 6-C Maths on Monday in Period 6, so he knows the class; he has had ten substitutions this month.
    const staff = [...STAFF, { id: "khan", name: "Mr Khan", isAdmin: false, isPrincipal: false, leftOn: null }];
    const maths6C = group(MATHS, "6-C");
    const t = timetable({
      staff,
      groups: [...GROUPS, maths6C],
      lessons: [...LESSONS, ...raoLessons("khan"), lesson("khan", maths6C.id, 1, "p6")],
      coversThisMonth: new Map([["khan", 10]]),
    });
    expect(noticePlan(t, RULES).groups.find((g) => g.groupId === hindi("6-C"))!.swap?.staffId).toBe("khan");
    // Mr Verma's load is the six periods of 6-A the plan gives him, fewer than Mr Khan's ten.
    expect(noticePlan(t, { ...RULES, order: "fewest_covers" }).groups.find((g) => g.groupId === hindi("6-C"))!.swap?.staffId).toBe("verma");
  });

  // Class teacher posts as the database keeps them: hers of 6-B until her last day, Mr Verma's of 8-A.
  const post = (staffId: string, section: string, validFrom: string, validTo: string | null = null) => ({ staffId, sectionId: sectionId(section), validFrom, validTo });
  const POSTS = [post("gupta", "6-B", "2026-04-01", "2026-12-31"), post("verma", "8-A", "2026-04-01")];
  const postsFor = (more: ReturnType<typeof post>[], handed: ReadonlySet<string> = new Set()) =>
    classTeachersForPlan("gupta", "2026-12-31", "2027-01-01", [...POSTS, ...more], handed);

  it("does not propose a next Class teacher for 6-B when the admin has already named one from the day after her last day", () => {
    const classTeachers = postsFor([post("das", "6-B", "2027-01-01")]);
    expect(classTeachers).toEqual([
      { staffId: "verma", sectionId: sectionId("8-A") },
      { staffId: "das", sectionId: sectionId("6-B") },
    ]);
    expect(noticePlan(timetable({ classTeachers }), RULES).nextClassTeacher).toEqual([]);
  });

  it("does not propose a next Class teacher for 6-B when the admin has named Mr Das from Friday 15 January, so Apply is not refused", () => {
    const classTeachers = postsFor([post("das", "6-B", "2027-01-15")]);
    expect(noticePlan(timetable({ classTeachers }), RULES).nextClassTeacher).toEqual([]);
  });

  it("does not propose Mr Das for 6-B when he becomes 9-A's Class teacher from Sunday 10 January", () => {
    const plan = noticePlan(timetable({ classTeachers: postsFor([post("das", "9-A", "2027-01-10")]) }), RULES);
    expect(plan.nextClassTeacher).toEqual([{ sectionId: sectionId("6-B"), label: "6-B", standIn: null }]);
  });

  it("judges who is free to become 6-B's Class teacher by the posts from the day after her last day, not on it", () => {
    // Mr Das is 9-A's Class teacher until her last day only, so from the handover day he holds no post.
    const plan = noticePlan(timetable({ classTeachers: postsFor([post("das", "9-A", "2026-04-01", "2026-12-31")]) }), RULES);
    expect(plan.nextClassTeacher).toEqual([{ sectionId: sectionId("6-B"), label: "6-B", standIn: { staffId: "das", name: "Mr Das", periodsAWeek: 1 } }]);
  });

  it("does not count 7-A as hers when she was named its Class teacher from Monday 1 February, after her last day, so Apply is not refused", () => {
    // Saving her last day cut that post down to 1 February alone (20261123120000_last_day_gives_back.sql): it still ends after her last day.
    const classTeachers = postsFor([post("gupta", "7-A", "2027-02-01", "2027-02-01")]);
    expect(classTeachers).toEqual([
      { staffId: "gupta", sectionId: sectionId("6-B") },
      { staffId: "verma", sectionId: sectionId("8-A") },
    ]);
    expect(noticePlan(timetable({ classTeachers }), RULES).nextClassTeacher.map((c) => c.label)).toEqual(["6-B"]);
  });

  it("does not plan again 6-B's Class teacher post once Apply has handed it over", () => {
    expect(postsFor([], new Set([sectionId("6-B")]))).toEqual([{ staffId: "verma", sectionId: sectionId("8-A") }]);
  });

  it("does not plan again a class of hers once Apply has handed it over, while her other classes are still planned", () => {
    const lessons = lessonsLeftToPlan(LESSONS, "gupta", new Set([hindi("6-A")]));
    expect(lessons.some((l) => l.groupId === hindi("6-A"))).toBe(false);
    expect(lessons.filter((l) => l.groupId === hindi("6-B")).length).toBe(6);
    const plan = noticePlan(timetable({ lessons }), RULES);
    expect(plan.groups.map((g) => g.groupId)).toEqual([hindi("6-B"), hindi("6-C"), hindi("7-A"), hindi("7-B")]);
  });

  it("hands over from the day after her last day, or from tomorrow once her last day has passed", () => {
    expect(handoverDay("2026-12-31", "2026-11-02")).toBe("2027-01-01");
    expect(handoverDay("2026-11-20", "2026-11-30")).toBe("2026-12-01");
  });

  it("says nothing is left for a new teacher when every class and the Class teacher post are taken", () => {
    const plan = noticePlan(timetable(), RULES);
    const left = whatIsLeft({ ...plan, groups: plan.groups.map((g) => ({ ...g, takenBy: g.takenBy ?? { staffId: "x", name: "X", knows: "subject" as const } })) }, new Set(), new Set([sectionId("6-B")]));
    expect(left.periods).toBe(0);
    expect(hireWords(plan, left)).toBeNull();
  });
});

describe("what Apply hands over for Mrs Gupta's classes", () => {
  it("hands over each class Rahat found a colleague for, and a swap's class only when the admin approved that swap", () => {
    const plan = noticePlan(timetable(), RULES);
    const without = noticeItems(plan, new Set());
    expect(without.groups.map((g) => g.group).sort()).toEqual([hindi("6-A"), hindi("7-A")]);
    expect(without.groups.every((g) => g.moves.length === 0)).toBe(true);
    const swap = plan.groups.find((g) => g.groupId === hindi("6-C"))!.swap!;
    const withSwap = noticeItems(plan, new Set([hindi("6-C")]));
    expect(withSwap.groups.find((g) => g.group === hindi("6-C"))).toEqual({
      group: hindi("6-C"),
      staff: swap.staffId,
      moves: swap.moves.map((m) => ({ lesson: m.lessonId, weekday: m.toWeekday, period: m.toPeriodId })),
    });
  });

  it("hands over 6-B's Class teacher post only when Rahat found someone for it", () => {
    expect(noticeItems(noticePlan(timetable(), RULES), new Set()).posts).toEqual([]);
    // Mr Das, Class teacher of no Section, teaches 6-B one period of Maths.
    const classTeachers = timetable().classTeachers.filter((c) => c.staffId !== "das");
    const posts = noticeItems(noticePlan(timetable({ classTeachers }), RULES), new Set()).posts;
    expect(posts).toEqual([{ section: sectionId("6-B"), staff: "das" }]);
  });

  it("refuses what the admin saw when the plan has changed since: another colleague, another swap, or one class more", () => {
    const plan = noticePlan(timetable(), RULES);
    const seen = noticeItems(plan, new Set([hindi("6-C")]));
    expect(sameNoticeItems(seen, { groups: [...seen.groups].reverse(), posts: seen.posts })).toBe(true);
    expect(sameNoticeItems(seen, { ...seen, groups: seen.groups.map((g, i) => (i === 0 ? { ...g, staff: "someone-else" } : g)) })).toBe(false);
    expect(sameNoticeItems(seen, { ...seen, groups: seen.groups.map((g) => ({ ...g, moves: [] })) })).toBe(false);
    expect(sameNoticeItems(seen, noticeItems(plan, new Set()))).toBe(false);
  });

  it("the admin's Apply is refused when the plan's Class teacher for 6-B is someone other than the one shown", () => {
    const seen = { groups: [], posts: [{ section: sectionId("6-B"), staff: "das" }] };
    expect(sameNoticeItems(seen, { groups: [], posts: [{ section: sectionId("6-B"), staff: "das" }] })).toBe(true);
    expect(sameNoticeItems(seen, { groups: [], posts: [{ section: sectionId("6-B"), staff: "verma" }] })).toBe(false);
  });
});

// Mr Verma's 8-B (Period 2) and 9-A (Period 4), every day, are classes Apply has since handed to him: two extra periods a day.
describe("the plan counts the classes already handed to a colleague towards the school's extra periods a day (#1743)", () => {
  const handed = (...sections: string[]) =>
    sections.map((sec) => ({ fromStaffId: "khan", groupId: hindi(sec), from: "2026-04-01", to: null, lessonIds: LESSONS.filter((l) => l.groupId === hindi(sec)).map((l) => l.id) }));
  const sixA = (plan: ReturnType<typeof noticePlan>) => plan.groups.find((g) => g.groupId === hindi("6-A"))!.takenBy?.name ?? null;
  const sixC = (plan: ReturnType<typeof noticePlan>) => plan.groups.find((g) => g.groupId === hindi("6-C"))!.swap?.staffId ?? null;

  it("gives Mr Verma no third extra period a day after two were handed to him", () => {
    const plan = noticePlan(timetable({ handed: handed("8-B", "9-A") }), RULES);
    expect(sixA(plan)).toBeNull();
    expect(sixC(plan)).toBeNull();
  });

  it("still gives him one more after one was handed over, and then offers no swap for a third", () => {
    const plan = noticePlan(timetable({ handed: handed("8-B") }), RULES);
    expect(sixA(plan)).toBe("Mr Verma");
    expect(sixC(plan)).toBeNull();
  });

  it("offers no swap that would move a class already handed to him", () => {
    const plan = noticePlan(timetable({ handed: handed("8-A") }), { ...RULES, maxADay: 4 });
    expect(sixC(plan)).toBeNull();
  });

  it("moves no handed-over class whose period changes later in the year", () => {
    // 8-A on Tuesdays is in Period 3 until 31 January and in Period 6 from 1 February: never both on one date.
    const later: DayLesson = { ...VERMA_8A_TUESDAY, id: "8a-later", periodId: "p6", validFrom: "2027-02-01" };
    const lessons = [later, ...LESSONS.map((l) => (l === VERMA_8A_TUESDAY ? { ...l, validTo: "2027-01-31" } : l))];
    const rows = handed("8-A").map((h) => ({ ...h, lessonIds: [...h.lessonIds, later.id] }));
    expect(sixC(noticePlan(timetable({ lessons, handed: rows }), { ...RULES, maxADay: 4 }))).toBeNull();
  });
});
