import { describe, expect, it } from "vitest";
import { absenceIn, awayOn, buildCoverDay, isIsoDay, isoWeekday, leftOnDay, lessonsOn, listedFor, lastDayTo, markableOn, needingCover, offeredFrom, taughtIn, type CoverDayInput, type DayAbsence, type DayGroup, type DayLesson } from "./cover-day";

// One day of cover as the Cover page reads it (docs/timetable.md, "The Cover
// page"). Tuesday 17 November 2026: Mrs Sharma (3-A's English) is away.

const TUE = "2026-11-17";
const P = [
  { id: "p1", name: "Period 1", startsAt: "08:00", endsAt: "08:40" },
  { id: "p2", name: "Period 2", startsAt: "08:40", endsAt: "09:20" },
  { id: "p3", name: "Period 3", startsAt: "09:20", endsAt: "10:00" },
];
const G: DayGroup[] = [
  { id: "eng3a", subjectId: "english", sectionIds: ["3a"], closedOn: null },
  { id: "eng5b", subjectId: "english", sectionIds: ["5b"], closedOn: null },
  { id: "maths3a", subjectId: "maths", sectionIds: ["3a"], closedOn: null },
  { id: "art", subjectId: "art", sectionIds: ["3a"], closedOn: "2026-11-17" },
];

function lesson(id: string, staffId: string, groupId: string, periodId: string, over: Partial<DayLesson> = {}): DayLesson {
  return { id, staffId, groupId, periodId, weekday: 2, roomId: null, validFrom: "2026-04-01", validTo: null, ...over };
}
function away(id: string, staffId: string, over: Partial<DayAbsence> = {}): DayAbsence {
  return { id, staffId, startsOn: TUE, endsOn: TUE, periodIds: null, reason: null, source: "self", reportedBy: staffId, createdAt: "2026-11-17T01:30:00Z", withdrawnAt: null, ...over };
}

function input(over: Partial<CoverDayInput> = {}): CoverDayInput {
  return {
    day: TUE,
    now: null,
    periods: P,
    lessons: [
      lesson("s1", "sharma", "eng3a", "p1"),
      lesson("s2", "sharma", "eng5b", "p2"),
      lesson("s3", "sharma", "eng3a", "p3"),
      lesson("m1", "mehta", "maths3a", "p2"),
      lesson("r1", "rao", "eng5b", "p1"),
    ],
    groups: G,
    absences: [away("a1", "sharma")],
    covers: [],
    coversThisMonth: new Map(),
    staff: [
      { id: "sharma", name: "Mrs Sharma", isAdmin: false, isPrincipal: false, leftOn: null },
      { id: "mehta", name: "Mr Mehta", isAdmin: false, isPrincipal: false, leftOn: null },
      { id: "rao", name: "Ms Rao", isAdmin: false, isPrincipal: false, leftOn: null },
      { id: "head", name: "Principal", isAdmin: false, isPrincipal: true, leftOn: null },
      { id: "admin", name: "Office admin", isAdmin: true, isPrincipal: false, leftOn: null },
      { id: "clerk", name: "Clerk", isAdmin: false, isPrincipal: false, leftOn: null },
    ],
    mySections: new Set(["3a", "5b"]),
    closedSections: new Set(),
    rules: { maxADay: 2, principal: "never", order: "knows_the_class" },
    ...over,
  };
}

describe("isoWeekday and lessonsOn", () => {
  it("reads the day's weekday as Postgres does", () => {
    expect(isoWeekday(TUE)).toBe(2);
    expect(isoWeekday("2026-11-22")).toBe(7);
  });

  it("keeps the lessons of that weekday, within their dates, their group not closed by then", () => {
    const groups = new Map(G.map((g) => [g.id, g] as const));
    const got = lessonsOn(
      TUE,
      [
        lesson("a", "x", "eng3a", "p1"),
        lesson("wed", "x", "eng3a", "p1", { weekday: 3 }),
        lesson("later", "x", "eng3a", "p1", { validFrom: "2026-11-18" }),
        lesson("ended", "x", "eng3a", "p1", { validTo: "2026-11-16" }),
        lesson("closed", "x", "art", "p1"),
      ],
      groups,
    );
    expect(got.map((l) => l.id)).toEqual(["a"]);
  });

  it("drops the lessons of a Class the calendar closes that day, unless another of the group's Sections is at school", () => {
    const groups = new Map([...G, { id: "eng35", subjectId: "english", sectionIds: ["3a", "5b"], closedOn: null }].map((g) => [g.id, g] as const));
    const got = lessonsOn(TUE, [lesson("a", "x", "eng3a", "p1"), lesson("b", "x", "eng5b", "p2"), lesson("c", "x", "eng35", "p3")], groups, new Set(["3a"]));
    expect(got.map((l) => l.id)).toEqual(["b", "c"]);
  });
});

describe("isIsoDay", () => {
  it("takes only a real day", () => {
    expect(isIsoDay("2026-11-17")).toBe(true);
    expect(isIsoDay("2026-11-31")).toBe(false);
    expect(isIsoDay("2026-02-29")).toBe(false);
    expect(isIsoDay("2028-02-29")).toBe(true);
    expect(isIsoDay("17-11-2026")).toBe(false);
    expect(isIsoDay(null)).toBe(false);
  });
});

describe("absenceIn", () => {
  it("finds the absence that takes someone out of a period, the earliest reported first", () => {
    const some = away("some", "sharma", { periodIds: ["p2"], createdAt: "2026-11-17T01:00:00Z" });
    const later = away("later", "sharma", { createdAt: "2026-11-17T02:00:00Z" });
    expect(absenceIn([later, some], "sharma", TUE, P[1]!)?.id).toBe("some");
    expect(absenceIn([later, some], "sharma", TUE, P[0]!)?.id).toBe("later");
    expect(absenceIn([some], "sharma", TUE, P[0]!)).toBeNull();
    expect(absenceIn([away("x", "sharma", { startsOn: "2026-11-18", endsOn: "2026-11-19" })], "sharma", TUE, P[0]!)).toBeNull();
  });

  it("still counts an absence taken back for the periods that began before she said she was back", () => {
    const back = away("back", "sharma", { withdrawnAt: "2026-11-17T08:45:00.000000" });
    expect(absenceIn([back], "sharma", TUE, P[1]!)?.id).toBe("back");
    expect(absenceIn([back], "sharma", TUE, P[2]!)).toBeNull();
    expect(absenceIn([away("early", "sharma", { withdrawnAt: "2026-11-16T18:00:00.000000" })], "sharma", TUE, P[0]!)).toBeNull();
  });

  it("counts back 40 seconds into a period as too late for it, and back on the minute it begins as in time, as confirm_cover() compares", () => {
    expect(absenceIn([away("b", "sharma", { withdrawnAt: "2026-11-17T08:40:40.000000" })], "sharma", TUE, P[1]!)?.id).toBe("b");
    expect(absenceIn([away("b", "sharma", { withdrawnAt: "2026-11-17T08:40:00.000001" })], "sharma", TUE, P[1]!)?.id).toBe("b");
    expect(absenceIn([away("b", "sharma", { withdrawnAt: "2026-11-17T08:40:00.000000" })], "sharma", TUE, P[1]!)).toBeNull();
  });

  it("counts a teacher away on a day only when an absence stands or was taken back after one of her periods began", () => {
    expect(awayOn(away("a", "sharma"), TUE, P)).toBe(true);
    expect(awayOn(away("a", "sharma"), "2026-11-18", P)).toBe(false);
    expect(awayOn(away("a", "sharma", { withdrawnAt: "2026-11-17T07:30:00.000000" }), TUE, P)).toBe(false);
    expect(awayOn(away("a", "sharma", { withdrawnAt: "2026-11-17T08:00:30.000000" }), TUE, P)).toBe(true);
    // Only Period 3, taken back during Period 2: not away for any of hers.
    expect(awayOn(away("a", "sharma", { periodIds: ["p3"], withdrawnAt: "2026-11-17T09:00:00.000000" }), TUE, P)).toBe(false);
  });
});

describe("taughtIn and listedFor", () => {
  const lessons = input().lessons;

  it("takes the day's lessons in the given Sections, by the day's bell times", () => {
    expect(taughtIn(TUE, lessons, G, new Set(), new Set(["5b"]), P).map((l) => l.id)).toEqual(["s2", "r1"]);
    expect(taughtIn(TUE, lessons, G, new Set(["5b"]), new Set(["5b"]), P)).toEqual([]);
    expect(taughtIn(TUE, lessons, G, new Set(), new Set(["5b"]), P.slice(1)).map((l) => l.id)).toEqual(["s2"]);
  });

  it("counts someone marked back only when that took her out of one of her lessons in the person's Sections, as the day's list shows her", () => {
    // Whoever arranges 5-B, where Mrs Sharma teaches only in Period 2 (8:40).
    const fiveB = new Set(["5b"]);
    const here = taughtIn(TUE, lessons, G, new Set(), fiveB, P);
    const backAt = (at: string) => away("a1", "sharma", { withdrawnAt: `2026-11-17T${at}.000000` });
    // Back at 8:30: Period 1 had begun, but not her 5-B lesson.
    expect(listedFor(backAt("08:30:00"), TUE, here, P)).toBe(false);
    expect(buildCoverDay(input({ absences: [backAt("08:30:00")], mySections: fiveB }))).toEqual([]);
    // Back at 8:45: her 5-B lesson had begun.
    expect(listedFor(backAt("08:45:00"), TUE, here, P)).toBe(true);
    expect(buildCoverDay(input({ absences: [backAt("08:45:00")], mySections: fiveB })).map((t) => t.staffId)).toEqual(["sharma"]);
  });

  it("counts an absence that stands on its days, and nobody taken back on a later day", () => {
    expect(listedFor(away("a", "sharma"), TUE, [], P)).toBe(true);
    expect(listedFor(away("a", "sharma"), "2026-11-18", [], P)).toBe(false);
    expect(listedFor(away("a", "sharma", { endsOn: "2026-11-18", withdrawnAt: "2026-11-17T09:00:00.000000" }), "2026-11-18", [], P)).toBe(false);
  });
});

describe("buildCoverDay", () => {
  it("lists the absent teacher's lessons in the person's Sections, in the order the day runs, each with Rahat's suggestion", () => {
    const [t, ...rest] = buildCoverDay(input());
    expect(rest).toEqual([]);
    expect(t!.staffId).toBe("sharma");
    expect(t!.absences.map((a) => a.id)).toEqual(["a1"]);
    expect(t!.rows.map((r) => [r.lessonId, r.status, r.suggestion?.staffId ?? null])).toEqual([
      // Period 1: Ms Rao teaches 5-B then; Mr Mehta is free and teaches 3-A.
      ["s1", "needs", "mehta"],
      // Period 2: Mr Mehta teaches 3-A; Ms Rao is free and teaches English.
      ["s2", "needs", "rao"],
      // Period 3: both free; Mr Mehta already has one, Ms Rao one, Mr Mehta knows 3-A.
      ["s3", "needs", "mehta"],
    ]);
    expect(t!.rows[1]!.suggestion).toMatchObject({ kind: "substitute", reason: { knows: "section", sectionId: "5b" } });
  });

  it("never offers the admin, the absent teacher, someone off the timetable or the principal while the school's setting says never", () => {
    const [t] = buildCoverDay(input());
    expect(t!.rows[0]!.choices.map((c) => c.staffId)).toEqual(["mehta"]);
  });

  it("offers the principal last, after everyone else who is free, once the school turns the setting on", () => {
    const [t] = buildCoverDay(input({ rules: { maxADay: 2, principal: "last", order: "knows_the_class" } }));
    expect(t!.rows[0]!.choices.map((c) => c.staffId)).toEqual(["mehta", "head"]);
    expect(t!.rows[0]!.choices[1]).toMatchObject({ isPrincipal: true });
  });

  it("leaves out lessons in Sections the person does not arrange", () => {
    const [t] = buildCoverDay(input({ mySections: new Set(["3a"]) }));
    expect(t!.rows.map((r) => r.lessonId)).toEqual(["s1", "s3"]);
  });

  it("covers only the chosen periods of a partial absence", () => {
    const [t] = buildCoverDay(input({ absences: [away("a1", "sharma", { periodIds: ["p3"] })] }));
    expect(t!.rows.map((r) => r.lessonId)).toEqual(["s3"]);
  });

  it("shows a confirmed cover as covered, and counts it against its person's day", () => {
    const [t] = buildCoverDay(input({ covers: [{ id: "c1", lessonId: "s1", kind: "supervision", staffId: "mehta" }] }));
    expect(t!.rows[0]).toMatchObject({ status: "covered", cover: { id: "c1" }, suggestion: null });
    // The current cover stays choosable for its own period.
    expect(t!.rows[0]!.choices.map((c) => c.staffId)).toContain("mehta");
    // Mr Mehta's Period 1 cover counts: in Period 3 he has one, Ms Rao has one (Period 2), and he knows 3-A.
    expect(t!.rows[2]!.suggestion?.staffId).toBe("mehta");
    expect(t!.rows[2]!.choices.find((c) => c.staffId === "mehta")?.coversThatDay).toBe(1);
  });

  it("needs cover again when whoever was to cover it has left by then", () => {
    const staff = input().staff.map((s) => (s.id === "mehta" ? { ...s, leftOn: "2026-11-16" } : s));
    const [t] = buildCoverDay(input({ staff, covers: [{ id: "c1", lessonId: "s1", kind: "supervision", staffId: "mehta" }] }));
    expect(t!.rows[0]).toMatchObject({ status: "needs", coverLeft: "mehta" });
    expect(t!.rows[0]!.choices.map((c) => c.staffId)).not.toContain("mehta");
  });

  it("marks a period over once it has ended today, with nothing to choose", () => {
    const [t] = buildCoverDay(input({ now: "08:45" }));
    expect(t!.rows.map((r) => r.status)).toEqual(["over", "needs", "needs"]);
    expect(t!.rows[0]!.choices).toEqual([]);
  });

  it("does not suggest someone who is away themselves", () => {
    const [t] = buildCoverDay(input({ absences: [away("a1", "sharma"), away("a2", "mehta", { createdAt: "2026-11-17T03:00:00Z" })] }));
    expect(t!.rows[0]!.suggestion).toBeNull();
    expect(t!.rows[0]!.choices.map((c) => c.staffId)).toEqual([]);
  });

  it("needs no cover for a lesson of a Class the calendar closes that day, but counts its teacher busy, as confirm_cover() does", () => {
    const [t] = buildCoverDay(input({ closedSections: new Set(["5b"]) }));
    // Period 2 (5-B) is not taught; Ms Rao's 5-B lesson in Period 1 still makes her busy then.
    expect(t!.rows.map((r) => r.lessonId)).toEqual(["s1", "s3"]);
    expect(t!.rows[0]!.choices.map((c) => c.staffId)).not.toContain("rao");
  });

  it("keeps a cover of a lesson the calendar closed later busy in its period, but not counted against its person's day (#868)", () => {
    // Ms Rao was to sit with 5-B in Period 2; 5-B's Class is then closed for the day. With one cover a day at most,
    // that cover would leave her full; it is no duty, so she is still put forward for 3-A's Period 3.
    const covers = [{ id: "c5", lessonId: "s2", kind: "supervision" as const, staffId: "rao" }];
    const [t] = buildCoverDay(input({ closedSections: new Set(["5b"]), covers, rules: { maxADay: 1, principal: "never", order: "knows_the_class" } }));
    expect(t!.rows.map((r) => r.lessonId)).toEqual(["s1", "s3"]);
    expect(t!.rows[1]!.suggestion).toMatchObject({ staffId: "rao", kind: "substitute" });
    expect(t!.rows[1]!.choices.find((c) => c.staffId === "rao")).toMatchObject({ coversThatDay: 0, full: false });
    // Taught after all (the day open again), the cover counts.
    const [open] = buildCoverDay(input({ covers, rules: { maxADay: 1, principal: "never", order: "knows_the_class" } }));
    expect(open!.rows.find((r) => r.lessonId === "s3")!.choices.find((c) => c.staffId === "rao")).toMatchObject({ coversThatDay: 1, full: true });
  });

  it("keeps a teacher back mid-morning busy in the periods that began before, and free after", () => {
    const [t] = buildCoverDay(input({ absences: [away("a1", "sharma"), away("a2", "mehta", { withdrawnAt: "2026-11-17T09:00:00.000000", createdAt: "2026-11-17T03:00:00Z" })] }));
    // Mr Mehta was away until 9:00, so he is away for Period 1 and free for Period 3.
    expect(t!.rows[0]!.choices.map((c) => c.staffId)).not.toContain("mehta");
    expect(t!.rows[2]!.choices.map((c) => c.staffId)).toContain("mehta");
  });

  it("drops a teacher who said she was back before the day began", () => {
    expect(buildCoverDay(input({ absences: [away("a1", "sharma", { withdrawnAt: "2026-11-16T19:00:00.000000" })] }))).toEqual([]);
  });

  it("lists anyone else away who teaches in the person's Sections, with no rows, after those with lessons", () => {
    const got = buildCoverDay(input({ absences: [away("a1", "sharma"), away("a3", "rao", { periodIds: ["p3"], createdAt: "2026-11-17T00:00:00Z" })] }));
    expect(got.map((t) => [t.staffId, t.rows.length])).toEqual([
      ["sharma", 3],
      ["rao", 0],
    ]);
  });

  it("keeps a teacher's second absence that day with her", () => {
    const got = buildCoverDay(
      input({ absences: [away("a1", "sharma", { periodIds: ["p1"] }), away("a2", "sharma", { periodIds: ["p3"], createdAt: "2026-11-17T04:00:00Z" })] }),
    );
    expect(got).toHaveLength(1);
    expect(got[0]!.absences.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(got[0]!.rows.map((r) => r.lessonId)).toEqual(["s1", "s3"]);
  });
});

describe("needingCover", () => {
  it("counts the periods still needing cover and whose they are", () => {
    expect(needingCover(buildCoverDay(input({ now: "08:45" })))).toEqual({ periods: 2, teacherIds: ["sharma"] });
    expect(needingCover(buildCoverDay(input({ absences: [] })))).toEqual({ periods: 0, teacherIds: [] });
  });
});

// The safety net for a teacher who leaves (#1106; the leaving plan's check 3,
// from Harsh's answers of 29 November 2026): from the day after her last day,
// each of her lessons nobody has taken over shows on the Substitution page.
// Mrs Gupta teaches Hindi to 6-A, 6-B and 7-A, and her last day is Thursday
// 31 December 2026. Mr Verma arranges substitutions for 6-A and 6-B.
describe("leftOnDay", () => {
  const THU = "2026-12-31";
  const FRI = "2027-01-01";
  const HINDI: DayGroup[] = [
    { id: "hin6a", subjectId: "hindi", sectionIds: ["6a"], closedOn: null },
    { id: "hin6b", subjectId: "hindi", sectionIds: ["6b"], closedOn: null },
    { id: "hin7a", subjectId: "hindi", sectionIds: ["7a"], closedOn: null },
  ];
  const onFriday = (id: string, staffId: string, groupId: string, periodId: string, over: Partial<DayLesson> = {}) => lesson(id, staffId, groupId, periodId, { weekday: 5, ...over });
  const person = (id: string, name: string, leftOn: string | null = null) => ({ id, name, isAdmin: false, isPrincipal: false, leftOn });
  function gupta(over: Partial<CoverDayInput> = {}): CoverDayInput {
    return input({
      day: FRI,
      lessons: [onFriday("g1", "gupta", "hin6a", "p1"), onFriday("g2", "gupta", "hin6b", "p2"), onFriday("g3", "gupta", "hin7a", "p3"), onFriday("v1", "verma", "hin6a", "p2")],
      groups: HINDI,
      absences: [],
      staff: [person("gupta", "Mrs Gupta", THU), person("verma", "Mr Verma"), person("iyer", "Mrs Iyer")],
      mySections: new Set(["6a", "6b"]),
      ...over,
    });
  }
  const nobody = (lessonId: string, periodId: string, groupId: string) => ({ lessonId, periodId, groupId, roomId: null, status: "nobody" });

  it("shows each of Mrs Gupta's lessons in the Sections the arranger looks after (6-A and 6-B) on Friday 1 January, the day after her last day, with nobody teaching it, in the order the day runs", () => {
    expect(leftOnDay(gupta())).toEqual([{ staffId: "gupta", leftOn: THU, rows: [nobody("g1", "p1", "hin6a"), nobody("g2", "p2", "hin6b")] }]);
  });

  it("shows nothing on Thursday 31 December, her last day, when she still teaches them", () => {
    const thursday = gupta().lessons.map((l) => ({ ...l, weekday: 4 }));
    expect(leftOnDay(gupta({ day: THU, lessons: thursday }))).toEqual([]);
  });

  it("leaves out a lesson the admin gave to Mrs Iyer from 1 January", () => {
    const lessons = [...gupta().lessons.map((l) => (l.id === "g1" ? { ...l, validTo: THU } : l)), onFriday("i1", "iyer", "hin6a", "p1", { validFrom: FRI })];
    expect(leftOnDay(gupta({ lessons }))).toEqual([{ staffId: "gupta", leftOn: THU, rows: [nobody("g2", "p2", "hin6b")] }]);
  });

  it("gives January back to her when her last day moves to Sunday 31 January 2027: nothing on 1 January, and her lessons show again on Monday 1 February", () => {
    const later = [person("gupta", "Mrs Gupta", "2027-01-31"), person("verma", "Mr Verma")];
    expect(leftOnDay(gupta({ staff: later }))).toEqual([]);
    const monday = gupta().lessons.map((l) => ({ ...l, weekday: 1 }));
    expect(leftOnDay(gupta({ staff: later, day: "2027-02-01", lessons: monday })).map((t) => t.rows.map((r) => r.lessonId))).toEqual([["g1", "g2"]]);
  });

  it("shows nothing for a Section the calendar closes that day", () => {
    expect(leftOnDay(gupta({ closedSections: new Set(["6a"]) }))).toEqual([{ staffId: "gupta", leftOn: THU, rows: [nobody("g2", "p2", "hin6b")] }]);
  });

  it("marks a period already over today as over", () => {
    expect(leftOnDay(gupta({ now: "08:45" }))[0]!.rows.map((r) => [r.lessonId, r.status])).toEqual([
      ["g1", "over"],
      ["g2", "nobody"],
    ]);
  });

  it("leaves a lesson an absence of hers still takes her out of to her card among those away, so it is never listed twice", () => {
    const absences = [away("a", "gupta", { startsOn: FRI, endsOn: FRI, periodIds: ["p1"] })];
    expect(leftOnDay(gupta({ absences }))[0]!.rows.map((r) => r.lessonId)).toEqual(["g2"]);
    expect(buildCoverDay(gupta({ absences })).map((t) => [t.staffId, t.rows.map((r) => r.lessonId)])).toEqual([["gupta", ["g1"]]]);
  });

  it("leaves out a lesson of hers that already has a substitute for the day, and her too once every lesson has one, so Waiting for you stops asking", () => {
    const covers = [{ id: "c1", lessonId: "g1", kind: "substitute" as const, staffId: "iyer" }];
    expect(leftOnDay(gupta({ covers }))).toEqual([{ staffId: "gupta", leftOn: THU, rows: [nobody("g2", "p2", "hin6b")] }]);
    const both = [...covers, { id: "c2", lessonId: "g2", kind: "substitute" as const, staffId: "iyer" }];
    expect(leftOnDay(gupta({ covers: both }))).toEqual([]);
  });

  it("keeps asking about her lesson when its substitute, Mrs Iyer, has herself left by that day, as the Substitution page shows it needing someone", () => {
    const covers = [{ id: "c1", lessonId: "g1", kind: "substitute" as const, staffId: "iyer" }];
    const staff = [person("gupta", "Mrs Gupta", THU), person("verma", "Mr Verma"), person("iyer", "Mrs Iyer", THU)];
    expect(leftOnDay(gupta({ covers, staff })).map((t) => [t.staffId, t.rows.map((r) => r.lessonId)])).toEqual([["gupta", ["g1", "g2"]]]);
    const page = buildCoverDay(gupta({ covers, staff }), { leavers: true }).find((t) => t.staffId === "gupta")!;
    expect(page.rows.find((r) => r.lessonId === "g1")!.status).toBe("needs");
  });

  it("lists whoever left first first, and counts none of their lessons among the periods needing a substitute for someone away", () => {
    const staff = [person("gupta", "Mrs Gupta", THU), person("khan", "Mr Khan", "2026-11-16"), person("verma", "Mr Verma")];
    const lessons = [...gupta().lessons, onFriday("k1", "khan", "hin6b", "p3")];
    expect(leftOnDay(gupta({ staff, lessons })).map((t) => t.staffId)).toEqual(["khan", "gupta"]);
    expect(needingCover(buildCoverDay(gupta({ staff, lessons })))).toEqual({ periods: 0, teacherIds: [] });
  });
});

describe("Mark a teacher absent offers a teacher only up to her last day", () => {
  const TODAY = "2026-11-30"; // Monday
  const person = (id: string, name: string, leftOn: string | null = null, isAdmin = false) => ({ id, name, isAdmin, isPrincipal: false, leftOn });
  const staff = [person("gupta", "Mrs Gupta", "2026-12-02"), person("verma", "Mr Verma"), person("iyer", "Mrs Iyer"), person("anita", "Anita Admin", null, true)];
  const here = new Set(["gupta", "verma", "iyer", "anita"]);
  const names = (list: readonly { name: string }[]) => list.map((t) => t.name);

  it("on the Substitution page for Thursday 3 December, Mark a teacher absent no longer offers Mrs Gupta, whose last day is Wednesday 2 December; on the page for 2 December it does (#1121)", () => {
    const list = markableOn(staff, here, "verma", TODAY);
    expect(names(offeredFrom(list, "2026-12-03"))).toEqual(["Mrs Iyer"]);
    expect(names(offeredFrom(list, "2026-12-02"))).toEqual(["Mrs Gupta", "Mrs Iyer"]);
  });

  it("moving the form's first day back to Tuesday 1 December offers her again, and her absence can run to Wednesday 2 December at most", () => {
    const list = markableOn(staff, here, "verma", TODAY);
    expect(names(offeredFrom(list, "2026-12-01"))).toEqual(["Mrs Gupta", "Mrs Iyer"]);
    expect(lastDayTo("2026-12-02", "2026-12-31")).toBe("2026-12-02");
    expect(lastDayTo(null, "2026-12-31")).toBe("2026-12-31");
    expect(lastDayTo("2027-03-31", "2026-12-31")).toBe("2026-12-31");
  });

  it("still offers Mrs Rao, whose last day is today, Monday 30 November, for an absence today", () => {
    const rao = [person("rao", "Mrs Rao", TODAY)];
    expect(names(offeredFrom(markableOn(rao, new Set(["rao"]), "verma", TODAY), TODAY))).toEqual(["Mrs Rao"]);
    expect(lastDayTo(TODAY, "2026-12-30")).toBe(TODAY);
  });

  it("never offers the admin, the person themselves, a teacher not teaching in their Sections, or one whose last day passed before today", () => {
    const withKhan = [...staff, person("khan", "Mr Khan", "2026-11-28")];
    expect(markableOn(withKhan, new Set(["gupta", "verma", "anita", "khan"]), "verma", TODAY)).toEqual([{ id: "gupta", name: "Mrs Gupta", leftOn: "2026-12-02" }]);
  });
});

describe("Record leave for someone offers only people still at school on the first day", () => {
  it("Record leave for someone offers a person read without a last day, and leaves out one whose last day is before the first day", () => {
    const people = [{ id: "verma", name: "Mr Verma" }, { id: "gupta", name: "Mrs Gupta", leftOn: "2026-12-02" }];
    expect(offeredFrom(people, "2026-12-03").map((p) => p.name)).toEqual(["Mr Verma"]);
    expect(offeredFrom(people, "2026-12-02").map((p) => p.name)).toEqual(["Mr Verma", "Mrs Gupta"]);
  });
});

describe("a substitute for a leaving teacher's lesson on the Substitution page (L6b)", () => {
  const THU = "2026-12-31";
  const FRI = "2027-01-01";
  const HINDI: DayGroup[] = [
    { id: "hin6a", subjectId: "hindi", sectionIds: ["6a"], closedOn: null },
    { id: "hin6b", subjectId: "hindi", sectionIds: ["6b"], closedOn: null },
    { id: "hin7a", subjectId: "hindi", sectionIds: ["7a"], closedOn: null },
  ];
  const onFriday = (id: string, staffId: string, groupId: string, periodId: string) => lesson(id, staffId, groupId, periodId, { weekday: 5 });
  const person = (id: string, name: string, leftOn: string | null = null) => ({ id, name, isAdmin: false, isPrincipal: false, leftOn });
  function gupta(over: Partial<CoverDayInput> = {}): CoverDayInput {
    return input({
      day: FRI,
      // Mrs Iyer teaches 7-A on Mondays only, so she is free all Friday.
      lessons: [
        onFriday("g1", "gupta", "hin6a", "p1"),
        onFriday("g2", "gupta", "hin6b", "p2"),
        onFriday("g3", "gupta", "hin7a", "p3"),
        onFriday("v1", "verma", "hin6a", "p2"),
        lesson("i1", "iyer", "hin7a", "p1", { weekday: 1 }),
      ],
      groups: HINDI,
      absences: [],
      staff: [person("gupta", "Mrs Gupta", THU), person("verma", "Mr Verma"), person("iyer", "Mrs Iyer")],
      mySections: new Set(["6a", "6b"]),
      ...over,
    });
  }

  it("On Friday 1 January, the day after Mrs Gupta's last day, each of her lessons in the Sections the arranger looks after (6-A and 6-B) needs a substitute, with Rahat's suggestion and who is free", () => {
    const left = buildCoverDay(gupta(), { leavers: true }).filter((t) => t.leftOn);
    expect(left.map((t) => [t.staffId, t.leftOn, t.absences, t.rows.map((r) => [r.lessonId, r.status])])).toEqual([
      ["gupta", THU, [], [["g1", "needs"], ["g2", "needs"]]],
    ]);
    // Mr Verma teaches 6-A in Period 2, so only Mrs Iyer is free then.
    const g2 = left[0]!.rows.find((r) => r.lessonId === "g2")!;
    expect(g2.choices.map((c) => c.staffId)).toEqual(["iyer"]);
    expect(g2.suggestion?.staffId).toBe("iyer");
  });

  it("shows her lesson as taken once a substitute is confirmed for it that day", () => {
    const covers = [{ id: "c1", lessonId: "g1", kind: "substitute" as const, staffId: "iyer" }];
    const rows = buildCoverDay(gupta({ covers }), { leavers: true }).find((t) => t.leftOn)!.rows;
    expect(rows.find((r) => r.lessonId === "g1")!.status).toBe("covered");
  });

  it("never suggests one colleague for two lessons in the same period, whether their teacher is away or has left", () => {
    // Mrs Sharma is away in Period 1 too, teaching 6-B there; Mr Verma and Mrs Iyer are both free in Period 1.
    const lessons = [...gupta().lessons, onFriday("s1", "sharma", "hin6b", "p1")];
    const staff = [...gupta().staff, person("sharma", "Mrs Sharma")];
    const absences = [away("a1", "sharma", { startsOn: FRI, endsOn: FRI })];
    const day = buildCoverDay(gupta({ lessons, staff, absences }), { leavers: true });
    const p1 = day.flatMap((t) => t.rows).filter((r) => r.periodId === "p1").map((r) => r.suggestion?.staffId);
    expect(p1).toHaveLength(2);
    expect(new Set(p1).size).toBe(2);
  });

  it("puts a teacher who is away first: when only Mrs Iyer is free in Period 1, Rahat suggests her for Mrs Sharma's class and nobody for Mrs Gupta's", () => {
    // Mrs Sharma is away in Period 1, teaching 6-B there; Mr Verma teaches 6-B in Period 1 too, so only Mrs Iyer is free.
    const lessons = [...gupta().lessons, onFriday("s1", "sharma", "hin6b", "p1"), onFriday("v2", "verma", "hin6b", "p1")];
    const staff = [...gupta().staff, person("sharma", "Mrs Sharma")];
    const absences = [away("a1", "sharma", { startsOn: FRI, endsOn: FRI })];
    const rows = buildCoverDay(gupta({ lessons, staff, absences }), { leavers: true }).flatMap((t) => t.rows);
    expect(rows.find((r) => r.lessonId === "s1")!.suggestion?.staffId).toBe("iyer");
    expect(rows.find((r) => r.lessonId === "g1")!.suggestion).toBeNull();
  });

  it("still counts none of her lessons among the periods needing a substitute for someone away, which Waiting for you lists apart", () => {
    expect(needingCover(buildCoverDay(gupta(), { leavers: true }))).toEqual({ periods: 0, teacherIds: [] });
  });

  it("shows nothing for her on Thursday 31 December, her last day", () => {
    const thursday = gupta().lessons.map((l) => ({ ...l, weekday: 4 }));
    expect(buildCoverDay(gupta({ day: THU, lessons: thursday }), { leavers: true })).toEqual([]);
  });
});
