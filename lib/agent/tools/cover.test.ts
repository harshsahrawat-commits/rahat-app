import { describe, expect, it, vi } from "vitest";
import type { CoverPage, MyAbsences, SectionDay } from "@/app/[school]/cover/read";
import type { AbsentTeacher, CoverRow, DayAbsence } from "@/lib/timetable/cover-day";
import type { CoverChoice } from "@/lib/timetable/suggest";
import { arrangeCoverChange } from "../changes/arrange-cover";
import type { TeachingSlot } from "@/lib/timetable/my-lessons";
import type { SectionLesson } from "@/lib/timetable/section-day";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { ServerSupabase, StaffToolContext } from "./context";
import { coverTools, lessonFits, periodNamed, REAL_COVER_TOOL_READS, type CoverToolReads } from "./cover";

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
    absences: vi.fn(async () => ({ today: "2026-11-17", periods: PERIODS, sessionEndsOn: "2027-03-31", lessonsByDay: {}, absences: [], teaches: true, leftOn: null, leaveTypes: [], ...mine })),
    lessons: vi.fn(async () => slots),
    sectionDay: vi.fn(async () => ({ session: true, otherSession: false, closed: false, periods: PERIODS, lessons: [] })),
    coverPage: vi.fn(async (): Promise<CoverPage> => ({ kind: "not_yours" })),
    leaveKinds: vi.fn(async () => []),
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
        coversOff: ["Your substitution for Period 4, Hindi, 5-A for Ms Rao on Wednesday 18 November is called off, and that class needs a substitute again."],
        overAt: null,
      },
    });
    expect(out.output).toEqual({ waiting: expect.any(String), lessonsNeedingSubstitution: 2, theirSubstitutionsCalledOff: 1 });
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
      { from: "2026-11-20", to: "2026-11-18" },
    ]) {
      const r = reads();
      const out = await run(r, input);
      expect(out.card, JSON.stringify(input)).toBeUndefined();
      expect(r.me, JSON.stringify(input)).not.toHaveBeenCalled();
    }
    // Whether a later day is leave is asked first; with no kind of leave offered, these stay refused as absences.
    for (const input of [
      { from: "2026-12-02" },
      { from: "2026-11-18", to: "2026-12-19" },
      { from: "2026-11-17", to: "2026-12-18" },
      { from: "2026-11-18", to: "2026-11-19", periods: ["Period 1"] },
    ]) {
      const r = reads();
      const out = await run(r, input);
      expect(out.card, JSON.stringify(input)).toBeUndefined();
      expect(out.output, JSON.stringify(input)).not.toHaveProperty("useInstead");
      expect(r.lessons, JSON.stringify(input)).not.toHaveBeenCalled();
    }
    expect((await run(reads(), { from: "2026-12-01", to: "2026-12-31" })).card).toBeDefined();
  });

  it("says they already said so, rather than proposing an absence the database would refuse", async () => {
    const out = await run(reads({}, { absences: [absence({ periodIds: [pid(3)] })] }), { from: "2026-11-18", periods: ["Period 3"] });
    expect(out.card).toBeUndefined();
    expect(out.output).toEqual({
      notProposed: 'This person already said they can\'t come on Wednesday 18 November, Period 3. To change it, they press "I can come after all" beside it on their home page, then tell Rahat again.',
    });
    // An approved leave's absence has no take-back button: the Leave page ends it.
    const onLeave = await run(reads({}, { absences: [absence({ source: "leave" })] }), { from: "2026-11-18" });
    expect(onLeave.card).toBeUndefined();
    expect(onLeave.output).toEqual({
      notProposed: "This person is on approved leave on Wednesday 18 November, the whole day. They cancel it, or say they are back, on the Leave page.",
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

  it("proposes today's emergency for someone who teaches no lesson, at a school that offers leave, as the Leave page sends it", async () => {
    const offered = { leaveKinds: vi.fn(async () => [{ id: pid(7), name: "Casual leave" }]) };
    const out = await run(reads(offered, { teaches: false }, []), { reason: "unwell", words: "Fever since last night" });
    expect(out.card?.tool).toBe("report_absence");
    expect(out.card?.proposal).toMatchObject({ reason: "unwell", emergency: true, note: "Fever since last night" });
    expect(out.output).toMatchObject({ lessonsNeedingSubstitution: 0 });
    // The reason and their words are still asked for first.
    expect((await run(reads(offered, { teaches: false }, []), {})).output).toMatchObject({ notProposed: expect.stringContaining("Ask them for the reason") });
    // Some periods of today are a teacher's: someone who teaches nothing sends the whole day, as on the Leave page.
    const some = await run(reads(offered, { teaches: false }, []), { reason: "unwell", words: "Fever since last night", periods: ["Period 1"] });
    expect(some.card).toBeUndefined();
    expect(some.output).toMatchObject({ notProposed: expect.stringContaining("for the whole day") });
  });

  it("sends a later day to apply_for_leave when the school offers a kind of leave, and keeps today an absence", async () => {
    const offered = () => ({ leaveKinds: vi.fn(async () => [{ id: pid(7), name: "Casual leave" }, { id: pid(8), name: "Medical leave" }]) });
    const later = reads(offered());
    const out = await run(later, { from: "2026-11-18", reason: "unwell" });
    expect(out.card).toBeUndefined();
    expect(out.output).toMatchObject({ useInstead: "apply_for_leave", kinds: ["Casual leave", "Medical leave"], notProposed: expect.stringContaining("a later day away is leave") });
    expect(later.me).not.toHaveBeenCalled();
    // Between two sessions too, when there is no session today to read absences from.
    expect((await run(reads(offered(), { teaches: false, leaveTypes: [] }), { from: "2026-11-18" })).output).toMatchObject({ useInstead: "apply_for_leave" });
    // From today, even for several days, it stays an absence, as on the home page's form: an emergency, with its reason and their words.
    const today = reads(offered());
    expect((await run(today, { to: "2026-11-19", reason: "family_emergency", words: "My father is in hospital." })).card?.tool).toBe("report_absence");
    // With no kind of leave offered, a later day stays an absence.
    expect((await run(reads(), { from: "2026-11-18" })).card?.tool).toBe("report_absence");
    // However far ahead or long, and for some periods of a later day: leave, with half a day.
    for (const input of [{ from: "2026-12-10" }, { from: "2026-11-18", to: "2027-01-08" }, { from: "2026-11-18", periods: ["Period 1"] }]) {
      expect((await run(reads(offered()), input)).output, JSON.stringify(input)).toMatchObject({ useInstead: "apply_for_leave" });
    }
    // From today, the absence's own limit holds.
    expect((await run(reads(offered()), { to: "2026-12-31", reason: "unwell", words: "Fever" })).output).toMatchObject({ notProposed: expect.not.stringContaining("leave") });
  });

  it("asks the reason and their words for today when the school offers leave, never guessing, and puts them on the card (docs/leave.md)", async () => {
    const offered = () => reads({ leaveKinds: vi.fn(async () => [{ id: pid(7), name: "Casual leave" }]) });
    const asks = async (input: Record<string, unknown>) => (await run(offered(), input)).output as { notProposed?: string; reasons?: string[] };
    expect(await asks({})).toMatchObject({ notProposed: expect.stringContaining("Ask them for the reason and a line on what happened"), reasons: ["unwell", "family_emergency", "other"] });
    expect(await asks({ reason: "personal", words: "A wedding" })).toMatchObject({ notProposed: expect.stringContaining("Ask them for the reason,") });
    expect(await asks({ reason: "unwell", words: null })).toMatchObject({ notProposed: expect.stringContaining("Ask them for a line on what happened") });
    const out = await run(offered(), { reason: "unwell", words: "  Fever since last night " });
    expect(out.card?.proposal).toMatchObject({ reason: "unwell", emergency: true, note: "Fever since last night" });
    // Her words stay on the card, never in the line the conversation keeps.
    expect(out.line).not.toContain("Fever");
    // With no kind of leave offered, today is as it was.
    expect((await run(reads(), {})).card?.proposal).not.toHaveProperty("emergency");
  });

  it("names five of their covers it calls off, and counts the rest on one line", async () => {
    const covers = Array.from({ length: 7 }, (_, i) =>
      slot({ day: `2026-11-${18 + i}`, period: "Period 4", startsAt: "10:20", endsAt: "11:00", what: "Hindi, 5-A", role: "cover", coverKind: "supervision", teacher: "Ms Rao" }),
    );
    const out = await run(reads({}, {}, covers), { from: "2026-11-18", to: "2026-11-25" });
    const off = (out.card?.proposal as { coversOff: string[] }).coversOff;
    expect(off).toHaveLength(6);
    expect(off[5]).toBe("2 more of your substitutions then are called off too.");
  });

  it("says no lesson needs cover when they teach none those days, and still proposes it", async () => {
    const out = await run(reads({}, {}, []), { from: "2026-11-21" });
    expect(out.card?.proposal).toMatchObject({ lessons: [], moreLessons: 0, coversOff: [] });
  });
});

// "Who is substituting in 3-A's Period 2?": 3-A's Tuesday, read by any member of staff.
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
      lessons: [{ period: "Period 2", times: "8:40 am to 9:20 am", lesson: "English, 3-A", teacher: "Mrs Sharma", takenBy: "Tarun Mehta", how: "teaches the lesson (substitute)" }],
    });
    expect(out.line).toBe("1 lesson, 1 with a substitution");
  });

  it("lists the whole day, both option groups of one period, rooms where they are set, and supervision as sitting with the class", async () => {
    const out = await ask(reads({ sectionDay: vi.fn(async () => dayOf()) }), { day: "2026-11-18" });
    const lessons = (out.output as { lessons: Record<string, string>[] }).lessons;
    expect(lessons).toHaveLength(4);
    expect(lessons[0]).toEqual({ period: "Period 1", times: "8 am to 8:40 am", lesson: "Mathematics, 3-A", teacher: "Ms Rao", room: "Room 12" });
    expect(lessons[2]).toMatchObject({ lesson: "Hindi, 3-A, 3-B", takenBy: "Mr Khan", how: "sits with the class (supervision)" });
    expect(lessons[3]).not.toHaveProperty("takenBy");
    expect(out.line).toBe("4 lessons, 2 with a substitution");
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

// "Arrange cover for today": the in-charge of Classes 3 and 5. Mrs Sharma is
// away the whole day (3-A's English in Period 1, its Maths in Period 2,
// covered already, and the Hindi group in Period 3); Ms Rao is away for
// Period 3 (5-A's English).
const sid = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;
const lid = (n: number) => `00000000-0000-4000-8000-0000000002${String(n).padStart(2, "0")}`;
const SHARMA = sid(1);
const RAO = sid(2);
const TARUN = sid(3);
const KHAN = sid(4);
const VERMA = sid(5);
const PRINCIPAL = sid(6);
const choice = (staffId: string, name: string, over: Partial<CoverChoice> = {}): CoverChoice => ({ staffId, name, isPrincipal: false, coversThatDay: 0, full: false, kind: "supervision", ...over });
const row = (over: Partial<CoverRow>): CoverRow => ({ lessonId: lid(1), periodId: pid(1), groupId: "g", roomId: null, status: "needs", cover: null, coverLeft: null, suggestion: null, choices: [], ...over });
const awayAll = (staffId: string, rows: CoverRow[]): AbsentTeacher => ({ staffId, absences: [absence({ staffId, startsOn: "2026-11-17", endsOn: "2026-11-17" })], rows });
const TEACHERS: AbsentTeacher[] = [
  awayAll(SHARMA, [
    row({ lessonId: lid(1), periodId: pid(1), groupId: "eng-3a", suggestion: { staffId: TARUN, kind: "substitute", reason: { knows: "section", sectionId: "sec-3a" } }, choices: [choice(TARUN, "Tarun Mehta", { kind: "substitute" }), choice(KHAN, "Imran Khan"), choice(PRINCIPAL, "Asha Nair", { isPrincipal: true })] }),
    row({ lessonId: lid(2), periodId: pid(2), groupId: "maths-3a", status: "covered", cover: { id: "c1", lessonId: lid(2), kind: "supervision", staffId: VERMA } }),
    row({ lessonId: lid(3), periodId: pid(3), groupId: "hin-3", choices: [choice(KHAN, "Imran Khan"), choice(VERMA, "Sunita Verma", { kind: "substitute", coversThatDay: 2, full: true })] }),
  ]),
  awayAll(RAO, [row({ lessonId: lid(4), periodId: pid(3), groupId: "eng-5a", suggestion: { staffId: KHAN, kind: "supervision", reason: { knows: null, coversThisMonth: 2 } }, choices: [choice(KHAN, "Imran Khan"), choice(VERMA, "Sunita Verma", { full: true, coversThatDay: 2 })] })]),
];
const PAGE: CoverPage = {
  kind: "day",
  today: "2026-11-17",
  day: "2026-11-17",
  days: [],
  session: { id: "session", name: "2026-27" },
  periods: PERIODS,
  teachers: TEACHERS,
  names: { [SHARMA]: "Mrs Sharma", [RAO]: "Ms Rao", [TARUN]: "Tarun Mehta", [KHAN]: "Imran Khan", [VERMA]: "Sunita Verma", [PRINCIPAL]: "Asha Nair" },
  labels: { sections: { "sec-3a": "3-A" }, lessons: { "eng-3a": "English, 3-A", "maths-3a": "Mathematics, 3-A", "hin-3": "Hindi, 3-A, 3-B", "eng-5a": "English, 5-A" }, subjects: { "eng-3a": "English", "hin-3": "Hindi", "eng-5a": "English" }, rooms: {} },
  markable: [],
  mayEndLeaveOf: [],
};
const arrange = (r: CoverToolReads, input: Record<string, unknown>) => tool(ctx, r, "arrange_cover").run({ day: null, teacher: null, choices: null, ...input } as never, undefined);
const withPage = (page: CoverPage = PAGE) => reads({ coverPage: vi.fn(async () => page) });
const LEFT_HINDI = "Period 3, Hindi, 3-A, 3-B, Mrs Sharma's: nobody is free within the school's substitution rules. Choose someone on the Substitution page, or name them to Rahat.";

describe("arrange_cover", () => {
  it("proposes Rahat's suggestion for each period that needs cover, with its reason, and leaves the one nobody is free for", async () => {
    const r = withPage();
    const out = await arrange(r, {});
    expect(r.coverPage).toHaveBeenCalledWith(ctx, "2026-11-17", []);
    expect(out.card).toEqual({
      tool: "arrange_cover",
      title: "Arrange substitutions",
      cannotUndo: true,
      proposal: {
        day: "2026-11-17",
        when: "Tuesday, 17 November 2026",
        covers: [
          { lessonId: lid(1), kind: "substitute", staffId: TARUN, line: "Period 1, English, 3-A, Mrs Sharma's: Tarun Mehta teaches it (substitute). Free in Period 1, and teaches 3-A.", was: null },
          { lessonId: lid(4), kind: "supervision", staffId: KHAN, line: "Period 3, English, 5-A, Ms Rao's: Imran Khan sits with the class (supervision). Free in Period 3, with the fewest substitutions this month (2).", was: null },
        ],
        left: [LEFT_HINDI],
        overAt: "08:40",
      },
    });
    expect(out.output).toEqual({ waiting: expect.any(String), substitutions: 2, leftForTheSubstitutionPage: 1 });
    const proposal = out.card!.proposal as Parameters<typeof arrangeCoverChange.lines>[0];
    expect(arrangeCoverChange.lines(proposal).at(-1)).toBe("Each teacher sees their substitution on their calendar at once.");
    expect(arrangeCoverChange.approve?.label(proposal)).toBe("Confirm 2 substitutions");
  });

  it("takes only the teacher named, and says who is away when nobody of that name is", async () => {
    const r = withPage();
    const rao = await arrange(r, { teacher: "ms rao" });
    expect((rao.card?.proposal as { covers: { lessonId: string }[] }).covers.map((c) => c.lessonId)).toEqual([lid(4)]);
    expect((await arrange(r, { teacher: "Mr Iyer" })).output).toMatchObject({ notProposed: expect.stringContaining('Nobody called "Mr Iyer" is away'), away: ["Mrs Sharma", "Ms Rao"] });
  });

  it("puts the colleague the person named on a period, from those free then, marking one who already has the day's covers", async () => {
    const out = await arrange(withPage(), { choices: [{ period: "3", lesson: "Hindi", person: "Sunita" }] });
    const covers = (out.card?.proposal as { covers: { lessonId: string; staffId: string; kind: string; line: string }[]; left: string[] }).covers;
    expect(covers.find((c) => c.lessonId === lid(3))).toEqual({
      lessonId: lid(3),
      kind: "substitute",
      staffId: VERMA,
      line: "Period 3, Hindi, 3-A, 3-B, Mrs Sharma's: Sunita Verma teaches it (substitute). Already has 2 substitutions that day.",
      was: null,
    });
    expect((out.card?.proposal as { left: string[] }).left).toEqual([]);
  });

  it("asks which lesson, which period or whom when the words fit none or several, and never puts one colleague in two classes at once", async () => {
    const r = withPage();
    expect((await arrange(r, { choices: [{ period: "Period 3", lesson: null, person: "Verma" }] })).output).toMatchObject({ lessons: ["English, 5-A", "Hindi, 3-A, 3-B"] });
    expect((await arrange(r, { choices: [{ period: "lunch", lesson: null, person: "Verma" }] })).output).toMatchObject({ periods: ["Period 1", "Period 2", "Period 3", "Period 4"] });
    expect((await arrange(r, { choices: [{ period: "2", lesson: null, person: "Verma" }] })).output).toMatchObject({ needingSubstitution: ["Period 1, English, 3-A", "Period 3, English, 5-A", "Period 3, Hindi, 3-A, 3-B"] });
    expect((await arrange(r, { choices: [{ period: "1", lesson: null, person: "Sunita" }] })).output).toMatchObject({ freeThen: ["Tarun Mehta", "Imran Khan", "Asha Nair"] });
    const twice = await arrange(r, { choices: [{ period: "3", lesson: "3-A", person: "Khan" }, { period: "3", lesson: "5-A", person: "Khan" }] });
    expect(twice.card).toBeUndefined();
    expect(twice.output).toMatchObject({ notProposed: "Imran Khan is chosen twice in Period 3. Choose someone else for one of them." });
    expect((await arrange(r, { choices: [{ period: "1", lesson: null, person: "Tarun" }, { period: "1", lesson: null, person: "Khan" }] })).output).toMatchObject({ fits: ["Tarun Mehta", "Imran Khan"] });
  });

  it("leaves for the Cover page a lesson whose suggestion the person put on another lesson then", async () => {
    const out = await arrange(withPage(), { choices: [{ period: "3", lesson: "Hindi", person: "Khan" }] });
    const p = out.card?.proposal as { covers: { lessonId: string; staffId: string }[]; left: string[] };
    expect(p.covers.map((c) => [c.lessonId, c.staffId])).toEqual([
      [lid(1), TARUN],
      [lid(3), KHAN],
    ]);
    expect(p.left).toEqual(["Period 3, English, 5-A, Ms Rao's: Rahat suggested Imran Khan, whom you chose for Hindi, 3-A, 3-B. Choose someone on the Substitution page, or name them to Rahat."]);
  });

  it("leaves Mrs Gupta's lessons, whose last day has passed, to the Substitution page: it proposes only for those away, and naming her finds nobody away", async () => {
    const gupta = sid(8);
    const leaver: AbsentTeacher = {
      staffId: gupta,
      leftOn: "2026-11-16",
      absences: [],
      rows: [row({ lessonId: lid(8), periodId: pid(4), groupId: "eng-3a", suggestion: { staffId: VERMA, kind: "substitute", reason: { knows: "section", sectionId: "sec-3a" } }, choices: [choice(VERMA, "Sunita Verma", { kind: "substitute" })] })],
    };
    const page = { ...PAGE, teachers: [...TEACHERS, leaver], names: { ...PAGE.names, [gupta]: "Mrs Gupta" } };
    const out = await arrange(withPage(page), {});
    const p = out.card?.proposal as { covers: { lessonId: string }[] };
    expect(p.covers.map((c) => c.lessonId)).not.toContain(lid(8));
    expect((await arrange(withPage(page), { teacher: "Gupta" })).output).toMatchObject({ notProposed: expect.stringContaining('Nobody called "Gupta" is away') });
  });

  it("replaces a cover by a colleague who has left, saying so, and dates a card by the first of its periods to end, for a later day too", async () => {
    const gone = sid(9);
    const left = [awayAll(SHARMA, [{ ...TEACHERS[0]!.rows[0]!, cover: { id: "c9", lessonId: lid(1), kind: "supervision", staffId: gone }, coverLeft: gone }])];
    const out = await arrange(withPage({ ...PAGE, teachers: left, names: { ...PAGE.names, [gone]: "Rekha Das" } }), {});
    const p = out.card?.proposal as { covers: { was: string | null; line: string }[]; overAt: string | null };
    expect(p.covers[0]).toMatchObject({ was: gone, line: expect.stringMatching(/ Rekha Das has left the school\.$/) });
    expect(p.overAt).toBe("08:40");
    const later = await arrange(withPage({ ...PAGE, day: "2026-11-18" }), { day: "2026-11-18" });
    expect((later.card?.proposal as { overAt: string | null }).overAt).toBe("08:40");
  });

  it("says a teacher away that day teaches no lesson in the Classes the person arranges for", async () => {
    const elsewhere = [awayAll(RAO, [])];
    expect((await arrange(withPage({ ...PAGE, teachers: elsewhere }), {})).output).toMatchObject({ notProposed: "Ms Rao teaches no lesson in the Classes you arrange substitutions for that day." });
  });

  it("proposes nothing for someone who arranges no cover, a day with no session, a day passed or too far, nobody away, or nothing left to cover", async () => {
    const said = async (page: CoverPage, input: Record<string, unknown> = {}) => (await arrange(withPage(page), input)).output as { notProposed: string };
    expect((await said({ kind: "not_yours" })).notProposed).toContain("Substitution in Charge");
    expect((await said({ kind: "no_session", today: "2026-11-17", day: "2026-11-17", days: [] })).notProposed).toBe("No session covers this day, so it has no timetable.");
    expect((await said(PAGE, { day: "2026-11-16" })).notProposed).toContain("has passed");
    expect((await said(PAGE, { day: "2026-12-02" })).notProposed).toBe("Substitutions are arranged for today and the next 14 days.");
    expect((await said({ ...PAGE, teachers: [] })).notProposed).toBe("Nobody is away on Tuesday 17 November in the Classes you arrange substitutions for.");
    const covered = TEACHERS.map((t) => ({ ...t, rows: t.rows.map((x) => ({ ...x, status: "covered" as const })) }));
    expect((await said({ ...PAGE, teachers: covered })).notProposed).toContain("No period still needs a substitute");
  });

  it("names who is free for each period when nobody is free within the rules for any of them", async () => {
    const none = TEACHERS.map((t) => ({ ...t, rows: t.rows.map((x) => ({ ...x, suggestion: null })) }));
    const out = await arrange(withPage({ ...PAGE, teachers: none }), {});
    expect(out.card).toBeUndefined();
    expect(out.output).toMatchObject({ periods: [{ period: "Period 1", lesson: "English, 3-A", teacher: "Mrs Sharma", freeThen: ["Tarun Mehta", "Imran Khan", "Asha Nair"] }, expect.anything(), expect.anything()] });
  });
});

describe("lessonFits", () => {
  it("fits a lesson by its subject or group, one of its Sections, or all of it", () => {
    expect(lessonFits("Hindi, 3-A, 3-B", "hindi")).toBe(true);
    expect(lessonFits("Hindi, 3-A, 3-B", "3b")).toBe(true);
    expect(lessonFits("Hindi, 3-A, 3-B", "Hindi 3-A 3-B")).toBe(true);
    expect(lessonFits("Hindi, 3-A, 3-B", "3")).toBe(false);
    expect(lessonFits("Hindi, 3-A, 3-B", "  ")).toBe(false);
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
