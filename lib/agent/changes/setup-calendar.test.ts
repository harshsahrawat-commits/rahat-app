import { describe, expect, it, vi } from "vitest";
import type { CalendarDay } from "@/lib/calendar/days";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion, fieldsOf } from "./index";
import { SETUP_WORDS } from "./setup-run";
import {
  CALENDAR_STARTS_LINE,
  NOT_TOLD_LINE,
  removeDayChange,
  saturdaysChange,
  saveDayChange,
  SETUP_CALENDAR_CHANGES,
  TELL_LINE,
  type DayRemove,
  type DaySave,
  type DaySnap,
  type SaturdaysSet,
} from "./setup-calendar";
import { setupCalendarRuntimes, type CalendarNow, type SetupCalendarActions } from "./setup-calendar-run";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CTX = { slug: "dev-school", db: {} as never, cardId: uid(900) };
const TODAY = "2026-11-05";
const SESSION = uid(2);
const IN_SESSION = { sessionId: SESSION, session: "2026-27" };

// ── Saturdays ──
const FIRST: SaturdaysSet = { ...IN_SESSION, classId: null, className: null, from: null, to: "second_fourth_off", weekId: null, school: null };
const SCHOOL_CHANGE: SaturdaysSet = { ...FIRST, from: "second_fourth_off", to: "all", school: "second_fourth_off" };
const CLASS_OWN: SaturdaysSet = { ...IN_SESSION, classId: uid(10), className: "Nursery", from: null, to: "none", weekId: null, school: "second_fourth_off" };
const CLASS_FOLLOWS: SaturdaysSet = { ...CLASS_OWN, from: "none", to: null, weekId: uid(50) };

// ── A day ──
const RAIN: DaySnap = { kind: "closed", name: "Heavy rain", startsOn: "2026-11-06", endsOn: "2026-11-06", wholeSchool: true, classIds: [], classes: null, marksDueOn: null };
const ADD: DaySave = { ...RAIN, ...IN_SESSION, sessionStarts: "2026-04-01", sessionEnds: "2027-03-31", replaces: null, before: null, tell: false, inWindow: true };
const DIWALI: DaySnap = { kind: "closed", name: "Diwali break", startsOn: "2026-11-09", endsOn: "2026-11-11", wholeSchool: false, classIds: [uid(10), uid(11)], classes: "Nursery to UKG", marksDueOn: null };
const MOVED: DaySave = { ...ADD, ...DIWALI, startsOn: "2026-11-09", endsOn: "2026-11-13", replaces: uid(60), before: DIWALI };
const EXAMS: DaySnap = { kind: "exam", name: "Half-yearly exams", startsOn: "2026-12-07", endsOn: "2026-12-12", wholeSchool: true, classIds: [], classes: null, marksDueOn: "2026-12-19" };
const REMOVE: DayRemove = { ...IN_SESSION, dayId: uid(60), day: DIWALI, tell: false, inWindow: true };

const row = (d: DaySnap, id: string): CalendarDay => ({ id, kind: d.kind, name: d.name, startsOn: d.startsOn, endsOn: d.endsOn, wholeSchool: d.wholeSchool, classLevelIds: d.classIds, marksDueOn: d.marksDueOn, createdAt: "2026-11-01T10:00:00Z" });

function actions(over: Partial<SetupCalendarActions> = {}): SetupCalendarActions {
  return {
    saveCalendarWeek: vi.fn(async () => ({ ok: true as const, id: uid(70) })),
    removeCalendarWeek: vi.fn(async () => ({ ok: true as const })),
    saveCalendarDay: vi.fn(async () => ({ ok: true as const, id: uid(80) })),
    removeCalendarDay: vi.fn(async () => ({ ok: true as const })),
    announceCalendarChange: vi.fn(async () => ({ ok: true as const })),
    ...over,
  };
}
const now = (c: Partial<CalendarNow> = {}) => ({ calendar: vi.fn(async () => ({ school: "second_fourth_off" as const, classWeeks: [], days: [], ...c })) });
const runtimes = (a: SetupCalendarActions, c: Partial<CalendarNow> = {}, today = TODAY) => setupCalendarRuntimes(a, now(c), () => today);
const undoOf = (done: unknown) => ({ undoWith: (done as { undoWith: unknown }).undoWith }) as never;

describe("School set-up's cards for the calendar", () => {
  it("are the changes Rahat knows, each with its own server half", () => {
    for (const spec of SETUP_CALENDAR_CHANGES) {
      expect(changeSpec(spec.tool), spec.tool).toBe(spec);
      expect(changeRuntime(spec.tool), spec.tool).not.toBeNull();
    }
    expect(SETUP_CALENDAR_CHANGES).toHaveLength(3);
  });

  it("read what the Saturdays become, saying the first ones start the calendar", () => {
    expect(saturdaysChange.lines(FIRST)).toEqual(["The whole school has the second and fourth Saturdays off in 2026-27", CALENDAR_STARTS_LINE]);
    expect(saturdaysChange.lines(SCHOOL_CHANGE)).toEqual(["The whole school is open every Saturday in 2026-27 (now it has the second and fourth Saturdays off)", "Classes with Saturdays of their own keep them."]);
    expect(saturdaysChange.lines(CLASS_OWN)).toEqual(["Nursery is closed every Saturday in 2026-27, Saturdays of its own", "The rest of the school has the second and fourth Saturdays off, as now."]);
    expect(saturdaysChange.lines(CLASS_FOLLOWS)).toEqual(["Nursery follows the school's Saturdays again in 2026-27, so it has the second and fourth Saturdays off", "Now it is closed every Saturday."]);
    expect(fieldsOf(saturdaysChange, CLASS_FOLLOWS)).toEqual([]);
    expect(editedVersion(saturdaysChange, SCHOOL_CHANGE, { to: "none" })).toMatchObject({ to: "none" });
    expect(editedVersion(saturdaysChange, SCHOOL_CHANGE, { to: "second_fourth_off" })).toBeNull();
  });

  it("read what a day becomes, with the sentence staff and families are told, or why nobody is", () => {
    expect(saveDayChange.lines(ADD)).toEqual(["Holiday or break: Heavy rain, on 6 Nov 2026, for the whole school", NOT_TOLD_LINE]);
    expect(saveDayChange.lines({ ...ADD, tell: true })).toEqual([
      "Holiday or break: Heavy rain, on 6 Nov 2026, for the whole school",
      'Every member of staff and the families of every child are told: "School is closed on Fri, 6 Nov 2026: Heavy rain"',
      TELL_LINE,
    ]);
    expect(saveDayChange.lines(MOVED)).toEqual([
      "Changed: Holiday or break: Diwali break, from 9 Nov 2026 to 13 Nov 2026, for Nursery to UKG",
      "It was Holiday or break: Diwali break, from 9 Nov 2026 to 11 Nov 2026, for Nursery to UKG.",
      NOT_TOLD_LINE,
    ]);
    const exams = { ...ADD, ...EXAMS, inWindow: false };
    expect(saveDayChange.lines(exams)).toEqual(["Exam week: Half-yearly exams, from 7 Dec 2026 to 12 Dec 2026, for the whole school", "Marks for its tests are due by 19 Dec 2026."]);
    expect(removeDayChange.lines({ ...REMOVE, tell: true })).toEqual([
      "Take off the calendar: Holiday or break: Diwali break, from 9 Nov 2026 to 11 Nov 2026, for Nursery to UKG",
      "It is kept as a record.",
      'Every member of staff and the families of Nursery to UKG are told: "Taken off the calendar: Diwali break for Nursery to UKG, Mon, 9 Nov 2026 to Wed, 11 Nov 2026"',
      TELL_LINE,
    ]);
  });

  it("open the page's own boxes in Edit, and refuse a day the page would refuse or that changes nothing", () => {
    expect(fieldsOf(saveDayChange, ADD).map((f) => f.key)).toEqual(["kind", "name", "startsOn", "endsOn"]);
    expect(fieldsOf(saveDayChange, { ...ADD, ...EXAMS }).map((f) => f.key)).toEqual(["kind", "name", "startsOn", "endsOn", "marksDueOn"]);
    expect(draftFrom(saveDayChange, ADD)).toMatchObject({ kind: "closed", name: "Heavy rain", startsOn: "2026-11-06" });
    expect(editedVersion(saveDayChange, ADD, { kind: "closed", name: "Heavy rain and flooding", startsOn: "2026-11-06", endsOn: "2026-11-07" })).toMatchObject({ name: "Heavy rain and flooding", endsOn: "2026-11-07" });
    expect(editedVersion(saveDayChange, ADD, { kind: "closed", name: "Heavy rain", startsOn: "2026-11-06", endsOn: "2026-11-05" })).toBeNull();
    expect(editedVersion(saveDayChange, ADD, { kind: "closed", name: "Heavy rain", startsOn: "2027-04-02", endsOn: "2027-04-02" })).toBeNull();
    expect(editedVersion(saveDayChange, ADD, { kind: "closed", name: "", startsOn: "2026-11-06", endsOn: "2026-11-06" })).toBeNull();
    // An exam week's marks are due within 90 days of its last day.
    expect(editedVersion(saveDayChange, { ...ADD, ...EXAMS }, { kind: "exam", name: EXAMS.name, startsOn: EXAMS.startsOn, endsOn: EXAMS.endsOn, marksDueOn: "2027-03-30" })).toBeNull();
    expect(editedVersion(saveDayChange, MOVED, { kind: "closed", name: "Diwali break", startsOn: "2026-11-09", endsOn: "2026-11-11" })).toBeNull();
    expect(fieldsOf(removeDayChange, REMOVE)).toEqual([]);
  });

  it("set the Saturdays through the page's own actions, and undo them except the first", async () => {
    const a = actions();
    const first = await runtimes(a, { school: null }).set_saturdays!.carryOut(FIRST, CTX);
    expect(first).toMatchObject({ ok: true, summary: "The whole school has the second and fourth Saturdays off in 2026-27" });
    expect(a.saveCalendarWeek).toHaveBeenCalledWith("dev-school", { sessionId: SESSION, classLevelId: null, saturdays: "second_fourth_off" });
    expect(await runtimes(a).set_saturdays!.undo(undoOf(first), CTX)).toEqual({ ok: false, words: expect.stringContaining("start the calendar") });

    const own = await runtimes(a).set_saturdays!.carryOut(CLASS_OWN, CTX);
    expect(a.saveCalendarWeek).toHaveBeenLastCalledWith("dev-school", { sessionId: SESSION, classLevelId: uid(10), saturdays: "none" });
    const withOwn = { classWeeks: [{ id: uid(51), classLevelId: uid(10), saturdays: "none" as const }] };
    expect(await runtimes(a, withOwn).set_saturdays!.undo(undoOf(own), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.removeCalendarWeek).toHaveBeenLastCalledWith("dev-school", uid(51));

    const follows = await runtimes(a, { classWeeks: [{ id: uid(50), classLevelId: uid(10), saturdays: "none" }] }).set_saturdays!.carryOut(CLASS_FOLLOWS, CTX);
    expect(follows).toMatchObject({ ok: true, summary: "Nursery follows the school's Saturdays again in 2026-27" });
    expect(a.removeCalendarWeek).toHaveBeenLastCalledWith("dev-school", uid(50));
    expect(await runtimes(a).set_saturdays!.undo(undoOf(follows), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.saveCalendarWeek).toHaveBeenLastCalledWith("dev-school", { sessionId: SESSION, classLevelId: uid(10), saturdays: "none" });

    const school = await runtimes(a).set_saturdays!.carryOut(SCHOOL_CHANGE, CTX);
    expect(await runtimes(a, { school: "none" }).set_saturdays!.undo(undoOf(school), CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await runtimes(a).set_saturdays!.undo({ undoWith: { sessionId: SESSION } } as never, CTX)).toEqual({ ok: false, words: SETUP_WORDS.lost });
  });

  it("set Saturdays only as the card found them", async () => {
    const a = actions();
    const changed = { ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince };
    expect(await runtimes(a, { school: "all" }).set_saturdays!.carryOut(SCHOOL_CHANGE, CTX)).toEqual(changed);
    expect(await runtimes(a, { classWeeks: [{ id: uid(51), classLevelId: uid(10), saturdays: "all" }] }).set_saturdays!.carryOut(CLASS_OWN, CTX)).toEqual(changed);
    // The Class's week taken back and set again since: not the week the card shows.
    expect(await runtimes(a, { classWeeks: [{ id: uid(52), classLevelId: uid(10), saturdays: "none" }] }).set_saturdays!.carryOut(CLASS_FOLLOWS, CTX)).toEqual(changed);
    expect(a.saveCalendarWeek).not.toHaveBeenCalled();
    expect(a.removeCalendarWeek).not.toHaveBeenCalled();
  });

  it("put a day on the calendar through the page's own action, and take it off again by Undo", async () => {
    const a = actions();
    const done = await runtimes(a).save_calendar_day!.carryOut(ADD, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Put on the calendar: Heavy rain, on 6 Nov 2026" });
    expect(a.saveCalendarDay).toHaveBeenCalledWith("dev-school", { sessionId: SESSION, replaces: null, kind: "closed", name: "Heavy rain", startsOn: "2026-11-06", endsOn: "2026-11-06", wholeSchool: true, classLevelIds: [], marksDueOn: "" });
    expect(a.announceCalendarChange).not.toHaveBeenCalled();
    expect(await runtimes(a, { days: [row(RAIN, uid(80))] }).save_calendar_day!.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.removeCalendarDay).toHaveBeenCalledWith("dev-school", uid(80));
    // Changed since on the page: left as it is.
    const b = actions();
    expect(await runtimes(b, { days: [row({ ...RAIN, endsOn: "2026-11-07" }, uid(80))] }).save_calendar_day!.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(b.removeCalendarDay).not.toHaveBeenCalled();
  });

  it("change a day only as the card showed it, and change it back by Undo", async () => {
    const a = actions();
    expect(await runtimes(a, { days: [row({ ...DIWALI, name: "Deepavali break" }, uid(60))] }).save_calendar_day!.carryOut(MOVED, CTX)).toEqual({ ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince });
    expect(await runtimes(a).save_calendar_day!.carryOut(MOVED, CTX)).toMatchObject({ reason: "changed_since" });
    expect(a.saveCalendarDay).not.toHaveBeenCalled();

    const done = await runtimes(a, { days: [row(DIWALI, uid(60))] }).save_calendar_day!.carryOut(MOVED, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Changed: Diwali break, from 9 Nov 2026 to 13 Nov 2026" });
    expect(a.saveCalendarDay).toHaveBeenCalledWith("dev-school", expect.objectContaining({ replaces: uid(60), endsOn: "2026-11-13", wholeSchool: false, classLevelIds: [uid(10), uid(11)] }));
    const moved = { ...DIWALI, endsOn: "2026-11-13" };
    expect(await runtimes(a, { days: [row(moved, uid(80))] }).save_calendar_day!.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.saveCalendarDay).toHaveBeenLastCalledWith("dev-school", expect.objectContaining({ replaces: uid(80), startsOn: "2026-11-09", endsOn: "2026-11-11" }));
  });

  it("tell staff and families the sentence the card showed, with no Undo after, and say so when telling fails", async () => {
    const a = actions();
    const told = await runtimes(a).save_calendar_day!.carryOut({ ...ADD, tell: true }, CTX);
    expect(a.announceCalendarChange).toHaveBeenCalledWith("dev-school", { dayId: uid(80), what: "School is closed on Fri, 6 Nov 2026: Heavy rain" });
    expect(told).toMatchObject({ ok: true, summary: "Put on the calendar: Heavy rain, on 6 Nov 2026; staff and families were told" });
    expect(await runtimes(a, { days: [row(RAIN, uid(80))] }).save_calendar_day!.undo(undoOf(told), CTX)).toEqual({ ok: false, words: expect.stringContaining("were told") });
    expect(a.removeCalendarDay).not.toHaveBeenCalled();

    const b = actions({ announceCalendarChange: vi.fn(async () => ({ ok: false as const, error: "Rahat couldn't send that." })) });
    const failed = await runtimes(b).save_calendar_day!.carryOut({ ...ADD, tell: true }, CTX);
    expect(failed).toMatchObject({ ok: true, summary: expect.stringContaining("telling staff and families failed (Rahat couldn't send that.), so tell them from the Calendar page") });
    // Nobody was told, so the day can still be taken off by Undo.
    expect(await runtimes(b, { days: [row(RAIN, uid(80))] }).save_calendar_day!.undo(undoOf(failed), CTX)).toEqual({ ok: true, outcome: "undone" });

    // Approved after the day left the next seven days: saved, and nobody is told, as the page would not ask.
    const c = actions();
    expect(await runtimes(c, {}, "2026-11-07").save_calendar_day!.carryOut({ ...ADD, tell: true }, CTX)).toMatchObject({ ok: true, summary: "Put on the calendar: Heavy rain, on 6 Nov 2026" });
    expect(c.announceCalendarChange).not.toHaveBeenCalled();
  });

  it("take a day off only as the card showed it, telling if asked, and put it back by Undo", async () => {
    const a = actions();
    expect(await runtimes(a).remove_calendar_day!.carryOut(REMOVE, CTX)).toEqual({ ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince });
    const done = await runtimes(a, { days: [row(DIWALI, uid(60))] }).remove_calendar_day!.carryOut(REMOVE, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Took Diwali break off the calendar" });
    expect(a.removeCalendarDay).toHaveBeenCalledWith("dev-school", uid(60));
    expect(await runtimes(a).remove_calendar_day!.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.saveCalendarDay).toHaveBeenCalledWith("dev-school", expect.objectContaining({ replaces: null, name: "Diwali break", classLevelIds: [uid(10), uid(11)] }));
    expect(await runtimes(a, { days: [row(DIWALI, uid(81))] }).remove_calendar_day!.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "changed_since" });

    const told = await runtimes(a, { days: [row(DIWALI, uid(60))] }).remove_calendar_day!.carryOut({ ...REMOVE, tell: true }, CTX);
    expect(a.announceCalendarChange).toHaveBeenCalledWith("dev-school", { dayId: uid(60), what: "Taken off the calendar: Diwali break for Nursery to UKG, Mon, 9 Nov 2026 to Wed, 11 Nov 2026" });
    expect(await runtimes(a).remove_calendar_day!.undo(undoOf(told), CTX)).toEqual({ ok: false, words: expect.stringContaining("were told") });
  });

  it("pass the page's own refusal on, and refuse a card it would not save", async () => {
    const a = actions({ saveCalendarDay: vi.fn(async () => ({ ok: false as const, error: "Set the school's Saturdays first." })) });
    expect(await runtimes(a).save_calendar_day!.carryOut(ADD, CTX)).toMatchObject({ ok: false, reason: "refused", words: expect.stringContaining("Set the school's Saturdays first.") });
    expect(a.announceCalendarChange).not.toHaveBeenCalled();
    expect(await runtimes(a).save_calendar_day!.carryOut({ ...ADD, endsOn: "2026-11-01" }, CTX)).toMatchObject({ ok: false, reason: "not_valid" });
    expect(await runtimes(a).save_calendar_day!.carryOut({ ...ADD, tell: true, inWindow: false }, CTX)).toMatchObject({ ok: false, reason: "not_valid" });
    expect(await runtimes(a).remove_calendar_day!.carryOut({ ...REMOVE, dayId: "x" }, CTX)).toMatchObject({ ok: false, reason: "not_valid" });
  });
});
