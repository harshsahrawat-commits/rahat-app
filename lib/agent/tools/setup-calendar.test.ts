import { describe, expect, it, vi } from "vitest";
import type { CalendarDay } from "@/lib/calendar/days";
import { CALENDAR_STARTS_LINE } from "../changes/setup-calendar";
import type { ServerSupabase, StaffToolContext, StaffWho } from "./context";
import type { SetupClass, SetupSession } from "./setup";
import { setupCalendarTools, type CalendarRead, type SetupCalendarReads } from "./setup-calendar";
import type { AnyRahatTool } from "./shape";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ADMIN: StaffWho = { admin: true, codes: ["setup.school"] };
const TEACHER: StaffWho = { admin: false, codes: ["attendance.take"] };
const ctxFor = (who: StaffWho): StaffToolContext => ({ db: {} as ServerSupabase, userId: "user-sharma", schoolId: uid(1), slug: "dev-school", today: "2026-11-05", sections: async () => [], who });

const SESSIONS: SetupSession[] = [
  { id: uid(2), name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31", current: true, terms: [], hasSections: true, hasSubjects: true },
  { id: uid(3), name: "2027-28", startsOn: "2027-04-01", endsOn: "2028-03-31", current: false, terms: [], hasSections: false, hasSubjects: false },
];
const CLASSES: SetupClass[] = [
  { id: uid(10), name: "Nursery", shortName: "Nur", standardLevel: null },
  { id: uid(11), name: "UKG", shortName: "UKG", standardLevel: null },
  { id: uid(12), name: "Class I", shortName: "I", standardLevel: 1 },
  { id: uid(13), name: "Class II", shortName: "II", standardLevel: 2 },
  { id: uid(20), name: "Class X", shortName: "X", standardLevel: 10 },
];
const day = (id: number, d: Partial<CalendarDay>): CalendarDay => ({
  id: uid(id),
  kind: "closed",
  name: "Diwali break",
  startsOn: "2026-11-09",
  endsOn: "2026-11-11",
  wholeSchool: true,
  classLevelIds: [],
  marksDueOn: null,
  createdAt: "2026-10-30T10:00:00Z",
  ...d,
});
const DIWALI = day(60, {});
const PTM = day(61, { kind: "ptm", name: "PTM", startsOn: "2026-11-21", endsOn: "2026-11-21", wholeSchool: false, classLevelIds: [uid(20)] });
const EXAMS = day(62, { kind: "exam", name: "Half-yearly exams", startsOn: "2026-12-07", endsOn: "2026-12-12", marksDueOn: "2026-12-19" });
const CAL: CalendarRead = { school: "second_fourth_off", classWeeks: [{ id: uid(50), classLevelId: uid(10), saturdays: "none" }], days: [DIWALI, PTM, EXAMS] };

function reads(cal: Partial<CalendarRead> = {}): SetupCalendarReads {
  return { sessions: vi.fn(async () => SESSIONS), classes: vi.fn(async () => CLASSES), calendar: vi.fn(async () => ({ ...CAL, ...cal })) };
}

const named = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;
const run = (tools: AnyRahatTool[], name: string, input: unknown) => named(tools, name).run(named(tools, name).input.parse(input), undefined);
const asAdmin = (r: SetupCalendarReads = reads()) => setupCalendarTools(ctxFor(ADMIN), r);

const SAT = { session: null, className: null };
const DAY = { do: "add", session: null, day: null, on: null, kind: null, name: null, startsOn: null, endsOn: null, wholeSchool: null, classes: null, marksDueOn: null, tell: false };

describe("Rahat's School set-up, the calendar", () => {
  it("is the admin's: anyone else gets no card", async () => {
    const tools = setupCalendarTools(ctxFor(TEACHER), reads());
    for (const [name, input] of [
      ["session_calendar", { session: null, from: null, to: null }],
      ["change_saturdays", { ...SAT, saturdays: "all" }],
      ["change_calendar_day", { ...DAY, kind: "closed", name: "Rain", startsOn: "2026-11-06" }],
    ] as const) {
      const out = await run(tools, name, input);
      expect(out.card, name).toBeUndefined();
      expect(out.output, name).toMatchObject({ notForThisPerson: expect.stringContaining("admin") });
    }
  });

  it("reads the session's calendar as the Calendar page shows it", async () => {
    expect((await run(asAdmin(), "session_calendar", { session: null, from: null, to: null })).output).toEqual({
      session: { name: "2026-27", dates: "1 Apr 2026 to 31 Mar 2027" },
      saturdays: "The whole school has the second and fourth Saturdays off",
      classesWithTheirOwnSaturdays: [{ class: "Nursery", saturdays: "closed every Saturday" }],
      days: [
        { kind: "Holiday or break", name: "Diwali break", dates: "9 Nov 2026 to 11 Nov 2026", for: "The whole school" },
        { kind: "PTM", name: "PTM", dates: "21 Nov 2026", for: "Class X" },
        { kind: "Exam week", name: "Half-yearly exams", dates: "7 Dec 2026 to 12 Dec 2026", for: "The whole school", marksDueBy: "19 Dec 2026" },
      ],
    });
    const nov = await run(asAdmin(), "session_calendar", { session: null, from: "2026-11-15", to: "2026-11-30" });
    expect((nov.output as { days: { name: string }[] }).days.map((d) => d.name)).toEqual(["PTM"]);
    expect((await run(asAdmin(reads({ school: null, classWeeks: [], days: [] })), "session_calendar", { session: "2027-28", from: null, to: null })).output).toMatchObject({ saturdays: expect.stringContaining("has not started") });
  });

  it("proposes the whole school's Saturdays, the first ones with no Undo", async () => {
    const first = await run(asAdmin(reads({ school: null, classWeeks: [], days: [] })), "change_saturdays", { ...SAT, saturdays: "second_fourth_off" });
    expect(first.card).toMatchObject({ tool: "set_saturdays", title: "The whole school: second and fourth Saturdays off", cannotUndo: true, proposal: { classId: null, from: null, to: "second_fourth_off" } });
    const change = await run(asAdmin(), "change_saturdays", { ...SAT, saturdays: "all" });
    expect(change.card).toMatchObject({ cannotUndo: false, proposal: { from: "second_fourth_off", to: "all", school: "second_fourth_off" } });
    expect((await run(asAdmin(), "change_saturdays", { ...SAT, saturdays: "second_fourth_off" })).output).toMatchObject({ notProposed: expect.stringContaining("already") });
    expect((await run(asAdmin(), "change_saturdays", { ...SAT, saturdays: "follow_school" })).card).toBeUndefined();
    // The card's own last words say it can't be undone (CARD_WORDS.cannotUndo); the line says what to do instead.
    expect(CALENDAR_STARTS_LINE).not.toContain("undone");
    expect(CALENDAR_STARTS_LINE).toContain("change the Saturdays later");
  });

  it("proposes a Class's own Saturdays, or following the school's again", async () => {
    const own = await run(asAdmin(), "change_saturdays", { ...SAT, className: "Class 10", saturdays: "none" });
    expect(own.card).toMatchObject({ title: "Class X: closed every Saturday", cannotUndo: false, proposal: { classId: uid(20), className: "Class X", from: null, to: "none", weekId: null } });
    const follow = await run(asAdmin(), "change_saturdays", { ...SAT, className: "nursery", saturdays: "follow_school" });
    expect(follow.card).toMatchObject({ title: "Nursery follows the school's Saturdays", proposal: { from: "none", to: null, weekId: uid(50) } });
    expect((await run(asAdmin(), "change_saturdays", { ...SAT, className: "UKG", saturdays: "follow_school" })).output).toMatchObject({ notProposed: "UKG follows the school's Saturdays already, so it has the second and fourth Saturdays off." });
    expect((await run(asAdmin(), "change_saturdays", { ...SAT, className: "UKG", saturdays: "second_fourth_off" })).card).toBeUndefined();
    expect((await run(asAdmin(), "change_saturdays", { ...SAT, className: "Class XIII", saturdays: "all" })).output).toMatchObject({ notFound: expect.stringContaining("Class XIII") });
    expect((await run(asAdmin(reads({ school: null, classWeeks: [] })), "change_saturdays", { ...SAT, className: "UKG", saturdays: "all" })).output).toMatchObject({ notProposed: expect.stringContaining("has not started") });
  });

  it("proposes a day, telling staff and families only when asked and in the next seven days", async () => {
    const rain = { ...DAY, kind: "closed", name: "  Heavy   rain ", startsOn: "2026-11-06" };
    const quiet = await run(asAdmin(), "change_calendar_day", rain);
    expect(quiet.card).toMatchObject({ tool: "save_calendar_day", title: "Put Heavy rain on the calendar", cannotUndo: false, proposal: { name: "Heavy rain", endsOn: "2026-11-06", wholeSchool: true, replaces: null, tell: false, inWindow: true } });
    expect(quiet.output).toMatchObject({ note: expect.stringContaining("nobody is told") });
    const told = await run(asAdmin(), "change_calendar_day", { ...rain, tell: true });
    expect(told.card).toMatchObject({ cannotUndo: true, proposal: { tell: true } });
    // Further ahead, it just appears on the calendar.
    const later = await run(asAdmin(), "change_calendar_day", { ...DAY, kind: "event", name: "Sports day", startsOn: "2027-01-15", classes: ["Class I", "Class 10", "nursery"], tell: true });
    expect(later.card).toMatchObject({ cannotUndo: false, proposal: { tell: false, inWindow: false, wholeSchool: false, classIds: [uid(12), uid(20), uid(10)], classes: "Nursery, Class I and Class X" } });
    expect(later.output).toMatchObject({ note: expect.stringContaining("not in the next seven days") });
  });

  it("refuses a day the Calendar page would refuse, before the card", async () => {
    const tools = asAdmin();
    const add = (over: Record<string, unknown>) => run(tools, "change_calendar_day", { ...DAY, kind: "closed", name: "Rain", startsOn: "2026-11-06", ...over });
    expect((await add({ startsOn: "2027-04-03" })).output).toMatchObject({ notProposed: expect.stringContaining("outside 2026-27") });
    expect((await add({ endsOn: "2026-11-01" })).output).toMatchObject({ notProposed: "A day can't end before it starts." });
    expect((await add({ kind: "exam", endsOn: "2026-11-07", marksDueOn: "2026-11-01" })).output).toMatchObject({ notProposed: expect.stringContaining("marks are due") });
    expect((await add({ wholeSchool: false })).output).toMatchObject({ notProposed: expect.stringContaining("which Classes") });
    expect((await add({ classes: ["Class XIII"] })).output).toMatchObject({ notFound: expect.stringContaining("Class XIII") });
    expect((await add({ name: null })).output).toMatchObject({ notProposed: expect.stringContaining("what kind of day") });
    expect((await add({ name: "Diwali break", startsOn: "2026-11-09", endsOn: "2026-11-11" })).output).toMatchObject({ notProposed: expect.stringContaining("on the calendar already") });
    expect((await run(asAdmin(reads({ school: null, days: [] })), "change_calendar_day", { ...DAY, kind: "closed", name: "Rain", startsOn: "2026-11-06" })).output).toMatchObject({ notProposed: expect.stringContaining("has not started") });
  });

  it("proposes a change to a day, keeping what is not named and its length when moved", async () => {
    const moved = await run(asAdmin(), "change_calendar_day", { ...DAY, do: "change", day: "diwali", startsOn: "2026-11-10" });
    expect(moved.card).toMatchObject({
      title: "Change Diwali break on the calendar",
      cannotUndo: false,
      proposal: { replaces: uid(60), name: "Diwali break", startsOn: "2026-11-10", endsOn: "2026-11-12", before: { startsOn: "2026-11-09", endsOn: "2026-11-11" } },
    });
    const forTwo = await run(asAdmin(), "change_calendar_day", { ...DAY, do: "change", day: "PTM", classes: ["Class I", "Class X"] });
    expect(forTwo.card?.proposal).toMatchObject({ classIds: [uid(12), uid(20)], classes: "Class I and Class X", startsOn: "2026-11-21", before: { classes: "Class X" } });
    const whole = await run(asAdmin(), "change_calendar_day", { ...DAY, do: "change", day: "PTM", wholeSchool: true });
    expect(whole.card?.proposal).toMatchObject({ wholeSchool: true, classIds: [], classes: null });
    const marks = await run(asAdmin(), "change_calendar_day", { ...DAY, do: "change", day: "Half-yearly exams", marksDueOn: "2026-12-21" });
    expect(marks.card?.proposal).toMatchObject({ kind: "exam", marksDueOn: "2026-12-21", before: { marksDueOn: "2026-12-19" } });
    expect((await run(asAdmin(), "change_calendar_day", { ...DAY, do: "change", day: "Diwali break", startsOn: "2026-11-09" })).output).toMatchObject({ notProposed: "That is how Diwali break is on the calendar already." });
    expect((await run(asAdmin(), "change_calendar_day", { ...DAY, do: "change", day: "Holi" })).output).toMatchObject({ notFound: expect.stringContaining("Holi") });
  });

  it("never turns a day for named Classes into a whole-school change, and takes none off for Classes it isn't just for", async () => {
    const ask = async (input: object) => (await run(asAdmin(), "change_calendar_day", { ...DAY, ...input })).card;
    expect(await ask({ kind: "closed", name: "Rain", startsOn: "2026-11-06", wholeSchool: true, classes: ["Class I"] })).toBeUndefined();
    expect((await ask({ do: "change", day: "PTM", startsOn: "2026-11-28", classes: [] }))?.proposal).toMatchObject({ wholeSchool: false, classIds: [uid(20)] });
    expect(await ask({ do: "remove", day: "Diwali break", classes: ["Class I"] })).toBeUndefined();
    expect(await ask({ do: "remove", day: "PTM", classes: ["Class I"] })).toBeUndefined();
    expect(await ask({ do: "remove", day: "PTM", classes: ["Class XIII"] })).toBeUndefined();
    expect(await ask({ do: "remove", day: "PTM", classes: ["Class X"] })).toMatchObject({ tool: "remove_calendar_day" });
  });

  it("asks which day when two share a name, and takes one off by its date", async () => {
    const two = reads({ days: [DIWALI, day(63, { name: "Diwali break", startsOn: "2027-03-02", endsOn: "2027-03-02", kind: "open" })] });
    expect((await run(asAdmin(two), "change_calendar_day", { ...DAY, do: "remove", day: "Diwali break" })).output).toMatchObject({ which: expect.stringContaining("More than one") });
    const off = await run(asAdmin(two), "change_calendar_day", { ...DAY, do: "remove", day: "Diwali break", on: "2026-11-10", tell: true });
    expect(off.card).toMatchObject({ tool: "remove_calendar_day", title: "Take Diwali break off the calendar", cannotUndo: true, proposal: { dayId: uid(60), tell: true, inWindow: true, day: { name: "Diwali break", wholeSchool: true } } });
    const ahead = await run(asAdmin(), "change_calendar_day", { ...DAY, do: "remove", day: "PTM", tell: true });
    expect(ahead.card).toMatchObject({ cannotUndo: false, proposal: { tell: false, inWindow: false, day: { classes: "Class X" } } });
  });
});
