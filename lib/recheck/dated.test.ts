// The re-check of everything dated: when the calendar closed a day, and
// whether that came after the arrangement (lib/recheck/dated.ts), and the
// cards for a meeting and a test (lib/recheck/dated-cards.ts), as a table of
// cases: a change, an arrangement, the expected outcome.
import { describe, expect, it } from "vitest";
import type { CalendarDay, DatedCalendar, SessionCalendar } from "@/lib/calendar/days";
import type { MeetingSeries } from "@/lib/my-calendar/meetings";
import { closedAfter, datedKey, nextOpenDay, openForAny, type CalendarHistory, type HistoryDay, type HistoryWeek } from "./dated";
import { MOVE_WITHIN_DAYS, meetingCards, testCards, type UpcomingTest } from "./dated-cards";

const SESSION = { id: "s1", startsOn: "2026-04-01", endsOn: "2027-03-31" };
const C4 = "class-4";
const C5 = "class-5";
const MEETING_SET_UP = "2026-11-02T06:00:00Z";
const BEFORE = "2026-10-01T06:00:00Z";
const AFTER = "2026-11-20T06:00:00Z";

function day(over: Partial<CalendarDay> & { id: string }): CalendarDay {
  return { kind: "closed", name: "Diwali break", startsOn: "2026-11-27", endsOn: "2026-11-27", wholeSchool: true, classLevelIds: [], marksDueOn: null, createdAt: AFTER, ...over };
}

function asHistory(d: CalendarDay, replacesId: string | null = null): HistoryDay {
  return { id: d.id, replacesId, kind: d.kind, startsOn: d.startsOn, endsOn: d.endsOn, wholeSchool: d.wholeSchool, classLevelIds: d.classLevelIds, createdAt: d.createdAt };
}

function week(over: Partial<HistoryWeek> & { id: string }): HistoryWeek {
  return { sessionId: SESSION.id, classLevelId: null, saturdays: "second_fourth_off", createdAt: "2026-04-01T06:00:00Z", removedAt: null, ...over };
}

function setUp(days: CalendarDay[], opts: { removed?: HistoryDay[]; replaces?: Record<string, string>; weeks?: HistoryWeek[]; calendar?: Partial<SessionCalendar> } = {}) {
  const weeks = opts.weeks ?? [week({ id: "w1" })];
  const live = weeks.filter((w) => w.removedAt === null);
  const calendar: SessionCalendar = {
    saturdays: live.find((w) => w.classLevelId === null)?.saturdays ?? null,
    classSaturdays: new Map(live.filter((w) => w.classLevelId !== null).map((w) => [w.classLevelId!, w.saturdays] as const)),
    days,
    ...opts.calendar,
  };
  const calendars: DatedCalendar[] = [{ startsOn: SESSION.startsOn, endsOn: SESSION.endsOn, calendar }];
  const all = [...days.map((d) => asHistory(d, opts.replaces?.[d.id] ?? null)), ...(opts.removed ?? [])];
  const history: CalendarHistory = { sessions: [SESSION], days: new Map(all.map((d) => [d.id, d] as const)), weeks };
  return { calendars, history };
}

describe("when the calendar closed a day, and whether that came after the arrangement", () => {
  it("names a holiday added after the arrangement, and nothing for one added before", () => {
    const { calendars, history } = setUp([day({ id: "diwali" })]);
    expect(closedAfter(calendars, history, "2026-11-27", null, MEETING_SET_UP)).toEqual({ ruleId: "diwali", since: AFTER, why: "Diwali break" });
    const before = setUp([day({ id: "diwali", createdAt: BEFORE })]);
    expect(closedAfter(before.calendars, before.history, "2026-11-27", null, MEETING_SET_UP)).toBeNull();
  });

  it("asks nothing on a school day, a Sunday, or a day of a session with no calendar", () => {
    const { calendars, history } = setUp([day({ id: "diwali" })]);
    expect(closedAfter(calendars, history, "2026-11-26", null, MEETING_SET_UP)).toBeNull();
    expect(closedAfter(calendars, history, "2026-11-29", null, MEETING_SET_UP)).toBeNull();
    const none = setUp([], { weeks: [] });
    expect(closedAfter(none.calendars, none.history, "2026-11-28", null, MEETING_SET_UP)).toBeNull();
  });

  it("dates a holiday written again from the first of the line that closed the day, so a rename neither asks again nor forgets a Keep", () => {
    const old = asHistory(day({ id: "diwali-1", name: "Diwali", createdAt: BEFORE }));
    const renamed = setUp([day({ id: "diwali-2", name: "Diwali holidays" })], { removed: [old], replaces: { "diwali-2": "diwali-1" } });
    expect(closedAfter(renamed.calendars, renamed.history, "2026-11-27", null, MEETING_SET_UP)).toBeNull();
    const oldAfter = { ...old, createdAt: "2026-11-10T06:00:00Z" };
    const renamedLater = setUp([day({ id: "diwali-2", name: "Diwali holidays" })], { removed: [oldAfter], replaces: { "diwali-2": "diwali-1" } });
    expect(closedAfter(renamedLater.calendars, renamedLater.history, "2026-11-27", null, MEETING_SET_UP)).toEqual({
      ruleId: "diwali-1",
      since: "2026-11-10T06:00:00Z",
      why: "Diwali holidays",
    });
  });

  it("dates a holiday widened to take in the day from the widening", () => {
    const old = asHistory(day({ id: "break-1", startsOn: "2026-11-23", endsOn: "2026-11-26", createdAt: BEFORE }));
    const wider = setUp([day({ id: "break-2", startsOn: "2026-11-23", endsOn: "2026-11-27" })], { removed: [old], replaces: { "break-2": "break-1" } });
    expect(closedAfter(wider.calendars, wider.history, "2026-11-27", null, MEETING_SET_UP)?.ruleId).toBe("break-2");
    expect(closedAfter(wider.calendars, wider.history, "2026-11-25", null, MEETING_SET_UP)).toBeNull();
  });

  it("needs every Class closed, and names the newest closure when they differ", () => {
    const one = setUp([day({ id: "c4-off", wholeSchool: false, classLevelIds: [C4] })]);
    expect(closedAfter(one.calendars, one.history, "2026-11-27", [C4, C5], MEETING_SET_UP)).toBeNull();
    expect(closedAfter(one.calendars, one.history, "2026-11-27", [C4], MEETING_SET_UP)?.ruleId).toBe("c4-off");
    // The whole school's holiday came before; Class 5's own closure came after it.
    const both = setUp([
      day({ id: "c4-off", wholeSchool: false, classLevelIds: [C4], createdAt: "2026-11-05T06:00:00Z" }),
      day({ id: "c5-off", wholeSchool: false, classLevelIds: [C5], createdAt: AFTER }),
    ]);
    expect(closedAfter(both.calendars, both.history, "2026-11-27", [C4, C5], MEETING_SET_UP)?.ruleId).toBe("c5-off");
  });

  it("names a week saved after the arrangement for a Saturday it has off, unless the week before had it off too", () => {
    const later = setUp([], { weeks: [week({ id: "w1", saturdays: "all", removedAt: AFTER }), week({ id: "w2", saturdays: "second_fourth_off", createdAt: AFTER })] });
    expect(closedAfter(later.calendars, later.history, "2026-11-28", null, MEETING_SET_UP)).toEqual({ ruleId: "week:w2", since: AFTER, why: "Fourth Saturday" });
    expect(closedAfter(later.calendars, later.history, "2026-11-21", null, MEETING_SET_UP)).toBeNull();
    const already = setUp([], { weeks: [week({ id: "w1", saturdays: "second_fourth_off", removedAt: AFTER }), week({ id: "w2", saturdays: "none", createdAt: AFTER })] });
    expect(closedAfter(already.calendars, already.history, "2026-11-28", null, MEETING_SET_UP)).toBeNull();
    expect(closedAfter(already.calendars, already.history, "2026-11-21", null, MEETING_SET_UP)?.ruleId).toBe("week:w2");
  });

  it("reads a Class's own week for its Saturdays", () => {
    const own = setUp([], { weeks: [week({ id: "w1", saturdays: "all" }), week({ id: "w-c4", classLevelId: C4, saturdays: "none", createdAt: AFTER })] });
    expect(closedAfter(own.calendars, own.history, "2026-11-21", [C4], MEETING_SET_UP)?.ruleId).toBe("week:w-c4");
    expect(closedAfter(own.calendars, own.history, "2026-11-21", null, MEETING_SET_UP)).toBeNull();
  });

  it("finds the next school day of any of the Classes", () => {
    const { calendars } = setUp([day({ id: "diwali", startsOn: "2026-11-27", endsOn: "2026-11-30" })]);
    expect(openForAny(calendars, "2026-11-27", null)).toBe(false);
    expect(nextOpenDay(calendars, "2026-11-27", null)).toBe("2026-12-01");
    expect(nextOpenDay(calendars, "2026-11-26", [C4])).toBe("2026-12-01");
  });
});

function meeting(over: Partial<MeetingSeries> = {}): MeetingSeries {
  return {
    id: "m1",
    title: "Olympiad Maths class",
    note: "",
    link: null,
    place: "Room 12",
    startsOn: "2026-11-07",
    startsAt: "16:00",
    minutes: 60,
    weekdays: [6],
    untilOn: "2027-03-27",
    organiserName: "Mrs Sharma",
    mine: true,
    organiserLeftOn: null,
    invitedAt: MEETING_SET_UP,
    changedAt: null,
    cancelledAt: null,
    daysOff: [],
    myCantCome: [],
    invited: [],
    cantCome: [],
    ...over,
  };
}

const TODAY = "2026-11-23";
const NOW = new Date("2026-11-23T05:00:00Z");

describe("a meeting on a day the calendar later closes", () => {
  // A break over two Saturdays of the weekly class, added after it was set up.
  const { calendars, history } = setUp([day({ id: "break", name: "Winter break", startsOn: "2026-11-27", endsOn: "2026-12-06" })]);

  it("raises one card for the organiser with every day the closure closes", () => {
    const cards = meetingCards([meeting()], calendars, history, TODAY, NOW, new Set());
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ key: datedKey("meeting", "m1", "break"), meetingId: "m1", ruleId: "break", days: ["2026-11-28", "2026-12-05"] });
  });

  it.each([
    ["someone else's meeting", meeting({ mine: false })],
    ["a meeting set up after the break was on the calendar", meeting({ invitedAt: "2026-11-21T06:00:00Z" })],
    ["a meeting changed after the break was on the calendar", meeting({ changedAt: "2026-11-21T06:00:00Z" })],
    ["a meeting cancelled as a whole", meeting({ cancelledAt: "2026-11-22T06:00:00Z" })],
    ["a meeting whose days are each cancelled", meeting({ daysOff: [{ on: "2026-11-28", at: AFTER }, { on: "2026-12-05", at: AFTER }] })],
    ["a meeting whose organiser leaves before", meeting({ organiserLeftOn: "2026-11-26" })],
  ])("raises nothing for %s", (_, m) => {
    expect(meetingCards([m], calendars, history, TODAY, NOW, new Set())).toEqual([]);
  });

  it("leaves out a day already cancelled, and a day already begun", () => {
    const oneOff = meetingCards([meeting({ daysOff: [{ on: "2026-11-28", at: AFTER }] })], calendars, history, TODAY, NOW, new Set());
    expect(oneOff[0]?.days).toEqual(["2026-12-05"]);
    const started = meetingCards([meeting()], calendars, history, "2026-11-28", new Date("2026-11-28T10:45:00Z"), new Set());
    expect(started[0]?.days).toEqual(["2026-12-05"]);
  });

  it("leaves out a card the organiser kept, and asks again for a later closure", () => {
    const kept = new Set([datedKey("meeting", "m1", "break")]);
    expect(meetingCards([meeting()], calendars, history, TODAY, NOW, kept)).toEqual([]);
    const more = setUp([day({ id: "break", name: "Winter break", startsOn: "2026-11-27", endsOn: "2026-12-06" }), day({ id: "rain", name: "Heavy rain", startsOn: "2026-12-12", endsOn: "2026-12-12" })]);
    expect(meetingCards([meeting()], more.calendars, more.history, TODAY, NOW, kept).map((c) => c.ruleId)).toEqual(["rain"]);
  });

  it("withdraws the card once the closure is taken back", () => {
    const none = setUp([]);
    expect(meetingCards([meeting()], none.calendars, none.history, TODAY, NOW, new Set())).toEqual([]);
  });
});

function test(over: Partial<UpcomingTest> = {}): UpcomingTest {
  return { testId: "t1", name: "Unit test 2", groupLabel: "Maths, 4-A", conductedOn: "2026-11-27", marksDueOn: "2026-12-04", classLevelIds: [C4], addedAt: MEETING_SET_UP, ...over };
}

describe("a test on a day the calendar later closes", () => {
  const { calendars, history } = setUp([day({ id: "diwali" })]);

  it("proposes the group's next school day, keeping a Marks due by that still comes after it", () => {
    expect(testCards([test()], calendars, history, TODAY, new Set())).toEqual([
      expect.objectContaining({ key: datedKey("test", "t1", "diwali"), on: "2026-11-27", moveTo: "2026-11-30", marksDueAfter: "2026-12-04" }),
    ]);
  });

  it("clears a Marks due by that would fall before the new day", () => {
    expect(testCards([test({ marksDueOn: "2026-11-27" })], calendars, history, TODAY, new Set())[0]?.marksDueAfter).toBeNull();
  });

  it.each([
    ["a test added after the closure", test({ addedAt: "2026-11-21T06:00:00Z" })],
    ["a test already held", test({ conductedOn: "2026-11-20" })],
    ["a test of a Class still open that day", test({ classLevelIds: [C4, C5] })],
  ])("raises nothing for %s", (_, t) => {
    const partial = setUp([day({ id: "diwali", wholeSchool: false, classLevelIds: [C4] })]);
    expect(testCards([t], partial.calendars, partial.history, TODAY, new Set())).toEqual([]);
  });

  it("asks for a date when no school day comes within a month, and leaves out a kept card", () => {
    const long = setUp([day({ id: "summer", name: "Summer break", startsOn: "2026-11-27", endsOn: "2027-01-10" })]);
    const card = testCards([test()], long.calendars, long.history, TODAY, new Set())[0];
    expect(card?.moveTo).toBeNull();
    expect(card?.marksDueAfter).toBe("2026-12-04");
    expect(MOVE_WITHIN_DAYS).toBe(30);
    expect(testCards([test()], calendars, history, TODAY, new Set([datedKey("test", "t1", "diwali")]))).toEqual([]);
  });
});
