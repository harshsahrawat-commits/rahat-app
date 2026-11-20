import { describe, expect, it, vi } from "vitest";
import type { MyAbsences, SectionDay } from "@/app/[school]/cover/read";
import type { DayAbsence } from "@/lib/timetable/cover-day";
import type { TeachingSlot } from "@/lib/timetable/my-lessons";
import type { SectionLesson } from "@/lib/timetable/section-day";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { ServerSupabase, StaffToolContext } from "./context";
import { coverTools, periodNamed, REAL_COVER_TOOL_READS, type CoverToolReads } from "./cover";

// "I can't come" from the Rahat bar (docs/timetable.md, "From the Rahat bar").
// Today is Tuesday 17 November 2026, 9:30 am in India; Tarun teaches 4-A's
// Maths in Period 1 and 3-B's English in Period 3 on Wednesdays, and covers
// Ms Rao's 5-A Hindi in Period 4 this Wednesday.

const ctx: StaffToolContext = { db: {} as ServerSupabase, userId: "user-tarun", schoolId: "school-dev", slug: "dev-school", today: "2026-11-17", sections: async () => [], who: { admin: false, codes: [] } };
const ME = "staff-tarun";
const NOW = new Date("2026-11-17T04:00:00Z");

/** A period's id, as the database gives one. */
const pid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const P = (n: number, startsAt: string, endsAt: string) => ({ id: pid(n), name: `Period ${n}`, startsAt, endsAt });
const PERIODS = [P(1, "08:00", "08:40"), P(2, "08:40", "09:20"), P(3, "09:20", "10:00"), P(4, "10:20", "11:00")];

const slot = (over: Partial<TeachingSlot>): TeachingSlot => ({
  key: `${over.day}:${over.period}`,
  day: "2026-11-18",
  lessonId: "l",
  period: "Period 1",
  startsAt: "08:00",
  endsAt: "08:40",
  what: "Mathematics, 4-A",
  room: null,
  role: "teach",
  coverKind: null,
  teacher: null,
  away: false,
  coveredBy: null,
  ...over,
});

const WEDNESDAY = [
  slot({ period: "Period 1", what: "Mathematics, 4-A" }),
  slot({ period: "Period 3", startsAt: "09:20", endsAt: "10:00", what: "English, 3-B" }),
  slot({ period: "Period 4", startsAt: "10:20", endsAt: "11:00", what: "Hindi, 5-A", role: "cover", coverKind: "substitute", teacher: "Ms Rao" }),
];

const absence = (over: Partial<DayAbsence>): DayAbsence => ({
  id: "abs",
  staffId: ME,
  startsOn: "2026-11-18",
  endsOn: "2026-11-18",
  periodIds: null,
  reason: null,
  source: "self",
  reportedBy: ME,
  createdAt: "2026-11-16T05:00:00Z",
  withdrawnAt: null,
  ...over,
});

function reads(over: Partial<CoverToolReads> = {}, mine: Partial<MyAbsences> = {}, slots: TeachingSlot[] = WEDNESDAY) {
  return {
    now: () => NOW,
    me: vi.fn(async () => ME),
    calendars: vi.fn(async () => []),
    absences: vi.fn(async () => ({ today: "2026-11-17", periods: PERIODS, sessionEndsOn: "2027-03-31", lessonsByDay: {}, absences: [], teaches: true, ...mine })),
    lessons: vi.fn(async () => slots),
    sectionDay: vi.fn(async () => ({ session: true, otherSession: false, closed: false, periods: PERIODS, lessons: [] })),
    ...over,
  } satisfies CoverToolReads;
}

const tool = (c: StaffToolContext, r: CoverToolReads, name: string) => coverTools(c, r).find((t) => t.name === name)!;
const run = (r: CoverToolReads, input: Record<string, unknown>, c: StaffToolContext = ctx) =>
  tool(c, r, "report_absence").run({ from: null, to: null, periods: null, reason: null, ...input } as never, undefined);

describe("report_absence", () => {
  it("proposes the whole day with the lessons that will need cover and the cover it calls off, reading the person's own days", async () => {
    const r = reads();
    const out = await run(r, { from: "2026-11-18", reason: "unwell" });
    expect(r.lessons).toHaveBeenCalledWith(ctx, ME, "2026-11-18", "2026-11-18", []);
    expect(out.card).toEqual({
      tool: "report_absence",
      title: "I can't come",
      cannotUndo: false,
      proposal: {
        startsOn: "2026-11-18",
        endsOn: "2026-11-18",
        periodIds: null,
        reason: "unwell",
        when: "Wednesday, 18 November 2026, the whole day",
        lessons: ["Period 1, Mathematics, 4-A", "Period 3, English, 3-B"],
        moreLessons: 0,
        coversOff: ["Your cover of Period 4, Hindi, 5-A for Ms Rao on Wednesday 18 November is called off, and that class needs cover again."],
        overAt: null,
      },
    });
    expect(out.output).toEqual({ waiting: expect.any(String), lessonsNeedingCover: 2, theirCoversCalledOff: 1 });
  });

  it("takes some periods of one day by the names the person used, in the bell times' order, and only their lessons in them", async () => {
    const out = await run(reads(), { from: "2026-11-18", periods: ["3", "period 1"] });
    expect(out.card?.proposal).toMatchObject({
      periodIds: [pid(1), pid(3)],
      when: "Wednesday, 18 November 2026, Period 1 and Period 3",
      lessons: ["Period 1, Mathematics, 4-A", "Period 3, English, 3-B"],
      coversOff: [],
      // A later day's periods are dated too: the card goes out of date once
      // Period 1 is over on Wednesday, if it is still waiting then.
      overAt: "08:40",
    });
    const unknown = await run(reads(), { from: "2026-11-18", periods: ["Zero period"] });
    expect(unknown.card).toBeUndefined();
    expect(unknown.output).toMatchObject({ periods: ["Period 1", "Period 2", "Period 3", "Period 4"] });
  });

  it("dates a card for some periods of today by the first of them to end, and names no period of the next session", async () => {
    const today = [slot({ day: "2026-11-17", period: "Period 3", startsAt: "09:20", endsAt: "10:00", what: "English, 3-B" })];
    const out = await run(reads({}, {}, today), { periods: ["Period 4", "Period 3"] });
    expect(out.card?.proposal).toMatchObject({ periodIds: [pid(3), pid(4)], overAt: "10:00" });
    const next = await run(reads({}, { sessionEndsOn: "2026-11-20" }), { from: "2026-11-23", periods: ["Period 3"] });
    expect(next.card).toBeUndefined();
    expect(next.output).toMatchObject({ notProposed: expect.stringContaining("next session") });
    // The whole day of the next session is the database's to check.
    expect((await run(reads({}, { sessionEndsOn: "2026-11-20" }), { from: "2026-11-23" })).card).toBeDefined();
  });

  it("cuts a long group's name short on the card rather than proposing nothing", async () => {
    const long = slot({ what: `Games, ${Array.from({ length: 40 }, (_, i) => `9-${i}`).join(", ")}` });
    const out = await run(reads({}, {}, [long]), { from: "2026-11-18", to: "2026-11-19" });
    const line = (out.card?.proposal as { lessons: string[] }).lessons[0]!;
    expect(line.length).toBeLessThanOrEqual(200);
    expect(line.endsWith("…")).toBe(true);
  });

  it("names the day of each lesson over several days, and counts those past the card's eight", async () => {
    const many = Array.from({ length: 11 }, (_, i) => slot({ day: `2026-11-${String(18 + Math.floor(i / 2)).padStart(2, "0")}`, period: i % 2 ? "Period 3" : "Period 1" }));
    const out = await run(reads({}, {}, many), { from: "2026-11-18", to: "2026-11-24" });
    const p = out.card?.proposal as { when: string; lessons: string[]; moreLessons: number };
    expect(p.when).toBe("Wednesday, 18 November 2026 to Tuesday, 24 November 2026");
    expect(p.lessons[0]).toBe("Wednesday 18 November: Period 1, Mathematics, 4-A");
    expect(p.lessons).toHaveLength(8);
    expect(p.moreLessons).toBe(3);
  });

  it("leaves out today's lessons that are over, and a lesson they are already away for", async () => {
    const today = [
      slot({ day: "2026-11-17", period: "Period 1", startsAt: "08:00", endsAt: "08:40" }),
      slot({ day: "2026-11-17", period: "Period 3", startsAt: "09:20", endsAt: "10:00", what: "English, 3-B" }),
      slot({ day: "2026-11-17", period: "Period 4", startsAt: "10:20", endsAt: "11:00", what: "Science, 4-A", away: true }),
    ];
    const out = await run(reads({}, {}, today), {});
    expect(out.card?.proposal).toMatchObject({ startsOn: "2026-11-17", when: "Tuesday, 17 November 2026, the whole day", lessons: ["Period 3, English, 3-B"] });
    const over = await run(reads({}, {}, today), { periods: ["Period 1"] });
    expect(over.card).toBeUndefined();
    expect(over.output).toEqual({ notProposed: "Period 1 is already over today (it ended at 8:40 am)." });
  });

  it("refuses what the form refuses: a day gone, too far ahead, too long, the wrong way round, periods over several days", async () => {
    for (const input of [
      { from: "2026-11-16" },
      { from: "2026-12-02" },
      { from: "2026-11-18", to: "2026-12-19" },
      { from: "2026-11-20", to: "2026-11-18" },
      { from: "2026-11-18", to: "2026-11-19", periods: ["Period 1"] },
    ]) {
      const r = reads();
      const out = await run(r, input);
      expect(out.card, JSON.stringify(input)).toBeUndefined();
      expect(r.me, JSON.stringify(input)).not.toHaveBeenCalled();
    }
    expect((await run(reads(), { from: "2026-12-01", to: "2026-12-31" })).card).toBeDefined();
  });

  it("says they already said so, rather than proposing an absence the database would refuse", async () => {
    const out = await run(reads({}, { absences: [absence({ periodIds: [pid(3)] })] }), { from: "2026-11-18", periods: ["Period 3"] });
    expect(out.card).toBeUndefined();
    expect(out.output).toEqual({
      notProposed: 'This person already said they can\'t come on Wednesday 18 November, Period 3. To change it, they press "I can come after all" beside it on their home page, then tell Rahat again.',
    });
    // Another period of the same day is not the same absence.
    expect((await run(reads({}, { absences: [absence({ periodIds: [pid(3)] })] }), { from: "2026-11-18", periods: ["Period 1"] })).card).toBeDefined();
  });

  it("proposes nothing for the admin, someone with no staff record here, or someone who teaches no lesson", async () => {
    const admin = reads();
    expect((await run(admin, {}, { ...ctx, who: { admin: true, codes: [] } })).card).toBeUndefined();
    expect(admin.me).not.toHaveBeenCalled();
    expect((await run(reads({ me: vi.fn(async () => null) }), {})).card).toBeUndefined();
    const none = await run(reads({}, { teaches: false }), {});
    expect(none.card).toBeUndefined();
    expect(none.output).toMatchObject({ notProposed: expect.stringContaining("teaches no lesson") });
  });

  it("names five of their covers it calls off, and counts the rest on one line", async () => {
    const covers = Array.from({ length: 7 }, (_, i) =>
      slot({ day: `2026-11-${18 + i}`, period: "Period 4", startsAt: "10:20", endsAt: "11:00", what: "Hindi, 5-A", role: "cover", coverKind: "supervision", teacher: "Ms Rao" }),
    );
    const out = await run(reads({}, {}, covers), { from: "2026-11-18", to: "2026-11-25" });
    const off = (out.card?.proposal as { coversOff: string[] }).coversOff;
    expect(off).toHaveLength(6);
    expect(off[5]).toBe("2 more of your covers then are called off too.");
  });

  it("says no lesson needs cover when they teach none those days, and still proposes it", async () => {
    const out = await run(reads({}, {}, []), { from: "2026-11-21" });
    expect(out.card?.proposal).toMatchObject({ lessons: [], moreLessons: 0, coversOff: [] });
  });
});

// "Who is covering 3-A's Period 2?": 3-A's Tuesday, read by any member of staff.
const SECTIONS = [
  { id: "sec-3a", label: "3-A" },
  { id: "sec-4a", label: "4-A" },
];
const withSections: StaffToolContext = { ...ctx, sections: async () => SECTIONS };
const lessonOf = (over: Partial<SectionLesson>): SectionLesson => ({ period: "Period 1", startsAt: "08:00", endsAt: "08:40", what: "Mathematics, 3-A", teacher: "Ms Rao", room: null, cover: null, ...over });
const THREE_A = [
  lessonOf({ room: "Room 12" }),
  lessonOf({ period: "Period 2", startsAt: "08:40", endsAt: "09:20", what: "English, 3-A", teacher: "Mrs Sharma", cover: { name: "Tarun Mehta", kind: "substitute" } }),
  lessonOf({ period: "Period 3", startsAt: "09:20", endsAt: "10:00", what: "Hindi, 3-A, 3-B", teacher: "Ms Verma", cover: { name: "Mr Khan", kind: "supervision" } }),
  lessonOf({ period: "Period 3", startsAt: "09:20", endsAt: "10:00", what: "Sanskrit, 3-A, 3-B", teacher: "Mr Iyer" }),
];
const dayOf = (over: Partial<SectionDay> = {}): SectionDay => ({ session: true, otherSession: false, closed: false, periods: PERIODS, lessons: THREE_A, ...over });
const ask = (r: CoverToolReads, input: Record<string, unknown>) => tool(withSections, r, "section_timetable").run({ section: "3-A", day: null, period: null, ...input } as never, undefined);

describe("section_timetable", () => {
  it("answers who covers one period, and how, reading that Section's day", async () => {
    const r = reads({ sectionDay: vi.fn(async () => dayOf()) });
    const out = await ask(r, { section: "3a", period: "period 2" });
    expect(r.sectionDay).toHaveBeenCalledWith(withSections, "sec-3a", "2026-11-17", []);
    expect(out.output).toEqual({
      section: "3-A",
      date: "Tuesday, 17 November 2026",
      lessons: [{ period: "Period 2", times: "8:40 am to 9:20 am", lesson: "English, 3-A", teacher: "Mrs Sharma", coveredBy: "Tarun Mehta", how: "teaches the lesson (substitute)" }],
    });
    expect(out.line).toBe("1 lesson, 1 covered");
  });

  it("lists the whole day, both option groups of one period, rooms where they are set, and supervision as sitting with the class", async () => {
    const out = await ask(reads({ sectionDay: vi.fn(async () => dayOf()) }), { day: "2026-11-18" });
    const lessons = (out.output as { lessons: Record<string, string>[] }).lessons;
    expect(lessons).toHaveLength(4);
    expect(lessons[0]).toEqual({ period: "Period 1", times: "8 am to 8:40 am", lesson: "Mathematics, 3-A", teacher: "Ms Rao", room: "Room 12" });
    expect(lessons[2]).toMatchObject({ lesson: "Hindi, 3-A, 3-B", coveredBy: "Mr Khan", how: "sits with the class (supervision)" });
    expect(lessons[3]).not.toHaveProperty("coveredBy");
    expect(out.line).toBe("4 lessons, 2 covered");
  });

  it("says a period has no lesson, or which periods there are when none fits the name", async () => {
    const r = reads({ sectionDay: vi.fn(async () => dayOf()) });
    expect((await ask(r, { period: "Period 4" })).output).toEqual({ section: "3-A", date: "Tuesday, 17 November 2026", period: "Period 4", times: "10:20 am to 11 am", noLesson: "3-A has no lesson in Period 4 that day." });
    expect((await ask(r, { period: "lunch" })).output).toMatchObject({ notFound: 'No period called "lunch" in that day\'s bell times.', periods: ["Period 1", "Period 2", "Period 3", "Period 4"] });
  });

  it("says when the day has no timetable: no session, another session's day, the Class closed, or no lessons at all", async () => {
    const said = async (d: Partial<SectionDay>) => (await ask(reads({ sectionDay: vi.fn(async () => dayOf(d)) }), {})).output;
    expect(await said({ session: false, lessons: [] })).toMatchObject({ noSession: expect.stringContaining("No session") });
    expect(await said({ otherSession: true, lessons: [] })).toMatchObject({ otherSession: expect.stringContaining("another session") });
    expect(await said({ closed: true, lessons: [] })).toMatchObject({ schoolClosed: expect.stringContaining("closed that day") });
    expect(await said({ lessons: [] })).toMatchObject({ lessons: [], nothing: "3-A has no lesson that day in the timetable." });
  });

  it("reads nothing for a Section the school does not have this session, or a day too far from today", async () => {
    const r = reads();
    expect((await ask(r, { section: "9-Z" })).output).toEqual({ notFound: 'No Section called "9-Z" this session.', sections: ["3-A", "4-A"] });
    expect((await ask(r, { day: "2026-11-09" })).output).toEqual({ notRead: "Ask for a day from Tuesday 10 November to Tuesday 1 December." });
    expect((await ask(r, { day: "2026-12-02" })).line).toBe("Too far from today");
    expect(r.sectionDay).not.toHaveBeenCalled();
  });
});

describe("periodNamed", () => {
  it("finds a period by its name whatever the spacing or case, else by its number when only one has it", () => {
    expect(periodNamed(PERIODS, "PERIOD-2")?.id).toBe(pid(2));
    expect(periodNamed(PERIODS, "4th period")?.id).toBe(pid(4));
    expect(periodNamed(PERIODS, "lunch")).toBeNull();
    const split = [...PERIODS, { id: "x", name: "Period 1A", startsAt: "", endsAt: "" }];
    expect(periodNamed(split, "period 1a")?.id).toBe("x");
    expect(periodNamed(split, "1")).toBeNull();
    expect(periodNamed([{ id: "a", name: "Period 1 (Mon)" }, { id: "b", name: "Period 1 (Tue)" }], "1")).toBeNull();
  });
});

describe("report_absence's reads", () => {
  it("ask for the person's own staff row in this school", async () => {
    const db = createMockSupabase({ user: { id: "user-tarun" }, responses: { "staff.select": { data: { id: ME } } } });
    expect(await REAL_COVER_TOOL_READS.me({ ...ctx, db: db as unknown as ServerSupabase })).toBe(ME);
    expect(db.callsFor("staff")).toEqual(
      expect.arrayContaining([
        { table: "staff", method: "eq", args: ["school_id", "school-dev"] },
        { table: "staff", method: "eq", args: ["user_id", "user-tarun"] },
      ]),
    );
  });
});
