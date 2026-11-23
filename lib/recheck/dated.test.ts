// The re-check of everything dated: when the calendar closed a day, and
// whether that came after the arrangement (lib/recheck/dated.ts), and the
// cards for a meeting and a test (lib/recheck/dated-cards.ts), as a table of
// cases: the calendar's history, an arrangement, the expected outcome.
import { describe, expect, it } from "vitest";
import type { DatedCalendar } from "@/lib/calendar/days";
import type { MeetingSeries } from "@/lib/my-calendar/meetings";
import { calendarAt, closedAfter, datedKey, nextOpenDay, openForAny, type CalendarHistory, type HistoryDay, type HistoryWeek } from "./dated";
import { MOVE_WITHIN_DAYS, meetingCards, testCards, type UpcomingTest } from "./dated-cards";

const SESSION = { id: "s1", startsOn: "2026-04-01", endsOn: "2027-03-31" };
const C4 = "class-4";
const C5 = "class-5";
const APRIL = "2026-04-01T06:00:00Z";
const JUNE = "2026-06-10T06:00:00Z";
const BEFORE = "2026-10-01T06:00:00Z";
const MEETING_SET_UP = "2026-11-02T06:00:00Z";
const AFTER = "2026-11-20T06:00:00Z";
const NOW = new Date("2026-11-23T05:00:00Z");
const TODAY = "2026-11-23";

/** A time as closedAfter() gives it. */
const at = (iso: string) => new Date(iso).toISOString();

function day(over: Partial<HistoryDay> & { id: string }): HistoryDay {
  return {
    sessionId: SESSION.id,
    kind: "closed",
    name: "Diwali break",
    startsOn: "2026-11-27",
    endsOn: "2026-11-27",
    wholeSchool: true,
    classLevelIds: [],
    createdAt: AFTER,
    removedAt: null,
    ...over,
  };
}

function week(over: Partial<HistoryWeek> & { id: string }): HistoryWeek {
  return { sessionId: SESSION.id, classLevelId: null, saturdays: "second_fourth_off", createdAt: APRIL, removedAt: null, ...over };
}

/** The history, and the calendar as it stands now, read from it. */
function setUp(days: HistoryDay[], weeks: HistoryWeek[] = [week({ id: "w1" })]) {
  const history: CalendarHistory = { sessions: [SESSION], days, weeks };
  const calendars: DatedCalendar[] = [{ startsOn: SESSION.startsOn, endsOn: SESSION.endsOn, calendar: calendarAt(history, SESSION.id, NOW.getTime()) }];
  return { calendars, history };
}

describe("when the calendar closed a day, and whether that came after the arrangement", () => {
  it("names a holiday added after the arrangement, and nothing for one added before", () => {
    const { history } = setUp([day({ id: "diwali" })]);
    expect(closedAfter(history, "2026-11-27", null, MEETING_SET_UP, NOW)).toEqual({ ruleId: "diwali", since: at(AFTER), why: "Diwali break" });
    const before = setUp([day({ id: "diwali", createdAt: BEFORE })]);
    expect(closedAfter(before.history, "2026-11-27", null, MEETING_SET_UP, NOW)).toBeNull();
  });

  it("asks nothing on a school day, a Sunday, a day of a session with no calendar, or a day of no session", () => {
    const { history } = setUp([day({ id: "diwali" })]);
    expect(closedAfter(history, "2026-11-26", null, MEETING_SET_UP, NOW)).toBeNull();
    expect(closedAfter(history, "2026-11-29", null, MEETING_SET_UP, NOW)).toBeNull();
    const none = setUp([], []);
    expect(closedAfter(none.history, "2026-11-28", null, MEETING_SET_UP, NOW)).toBeNull();
    const outside = setUp([day({ id: "later", startsOn: "2027-04-02", endsOn: "2027-04-02" })]);
    expect(closedAfter(outside.history, "2027-04-02", null, MEETING_SET_UP, NOW)).toBeNull();
  });

  it("keeps a holiday written again as the same closure, so a rename neither asks again nor forgets a Keep", () => {
    const renamed = setUp([
      day({ id: "diwali-1", name: "Diwali", createdAt: BEFORE, removedAt: AFTER }),
      day({ id: "diwali-2", name: "Diwali holidays", createdAt: AFTER }),
    ]);
    expect(closedAfter(renamed.history, "2026-11-27", null, MEETING_SET_UP, NOW)).toBeNull();
    const renamedLater = setUp([
      day({ id: "diwali-1", name: "Diwali", createdAt: "2026-11-10T06:00:00Z", removedAt: AFTER }),
      day({ id: "diwali-2", name: "Diwali holidays", createdAt: AFTER }),
    ]);
    expect(closedAfter(renamedLater.history, "2026-11-27", null, MEETING_SET_UP, NOW)).toEqual({
      ruleId: "diwali-1",
      since: at("2026-11-10T06:00:00Z"),
      why: "Diwali holidays",
    });
  });

  it("dates a holiday widened to take in the day from the widening", () => {
    const wider = setUp([
      day({ id: "break-1", startsOn: "2026-11-23", endsOn: "2026-11-26", createdAt: BEFORE, removedAt: AFTER }),
      day({ id: "break-2", startsOn: "2026-11-23", endsOn: "2026-11-27" }),
    ]);
    expect(closedAfter(wider.history, "2026-11-27", null, MEETING_SET_UP, NOW)?.ruleId).toBe("break-2");
    expect(closedAfter(wider.history, "2026-11-25", null, MEETING_SET_UP, NOW)).toBeNull();
  });

  it("asks again for a day that opened and closed again, naming the later closure", () => {
    const again = setUp([
      day({ id: "rain-1", name: "Heavy rain", createdAt: "2026-11-05T06:00:00Z", removedAt: "2026-11-10T06:00:00Z" }),
      day({ id: "rain-2", name: "Heavy rain" }),
    ]);
    expect(closedAfter(again.history, "2026-11-27", null, MEETING_SET_UP, NOW)).toEqual({ ruleId: "rain-2", since: at(AFTER), why: "Heavy rain" });
  });

  it("needs every Class closed, and names the newest closure when they differ", () => {
    const one = setUp([day({ id: "c4-off", wholeSchool: false, classLevelIds: [C4] })]);
    expect(closedAfter(one.history, "2026-11-27", [C4, C5], MEETING_SET_UP, NOW)).toBeNull();
    expect(closedAfter(one.history, "2026-11-27", [C4], MEETING_SET_UP, NOW)?.ruleId).toBe("c4-off");
    // Class 4's closure came first; Class 5's, which closed the day for the whole group, after it.
    const both = setUp([
      day({ id: "c4-off", wholeSchool: false, classLevelIds: [C4], createdAt: "2026-11-05T06:00:00Z" }),
      day({ id: "c5-off", wholeSchool: false, classLevelIds: [C5], createdAt: AFTER }),
    ]);
    expect(closedAfter(both.history, "2026-11-27", [C4, C5], MEETING_SET_UP, NOW)).toEqual({ ruleId: "c5-off", since: at(AFTER), why: "Diwali break" });
  });

  it("asks nothing when a new rule lands on a day that was closed already when the arrangement was made", () => {
    // A holiday on the second Saturday, which the school's week had off since April.
    const saturday = setUp([day({ id: "diwali", startsOn: "2026-11-14", endsOn: "2026-11-14" })]);
    expect(closedAfter(saturday.history, "2026-11-14", null, MEETING_SET_UP, NOW)).toBeNull();
    // Class 4's own day inside a whole-school break that was already there.
    const inside = setUp([
      day({ id: "break", startsOn: "2026-11-23", endsOn: "2026-11-30", createdAt: BEFORE }),
      day({ id: "c4-off", wholeSchool: false, classLevelIds: [C4] }),
    ]);
    expect(closedAfter(inside.history, "2026-11-27", [C4], MEETING_SET_UP, NOW)).toBeNull();
  });

  it("names a week saved after the arrangement for a Saturday it has off, unless the week before had it off too", () => {
    const later = setUp([], [week({ id: "w1", saturdays: "all", removedAt: AFTER }), week({ id: "w2", saturdays: "second_fourth_off", createdAt: AFTER })]);
    expect(closedAfter(later.history, "2026-11-28", null, MEETING_SET_UP, NOW)).toEqual({ ruleId: "week:w2", since: at(AFTER), why: "Fourth Saturday" });
    expect(closedAfter(later.history, "2026-11-21", null, MEETING_SET_UP, NOW)).toBeNull();
    const already = setUp([], [week({ id: "w1", saturdays: "second_fourth_off", removedAt: AFTER }), week({ id: "w2", saturdays: "none", createdAt: AFTER })]);
    expect(closedAfter(already.history, "2026-11-28", null, MEETING_SET_UP, NOW)).toBeNull();
    expect(closedAfter(already.history, "2026-11-21", null, MEETING_SET_UP, NOW)?.ruleId).toBe("week:w2");
  });

  it("names the school's week when it is set up after the arrangement", () => {
    const first = setUp([], [week({ id: "w1", createdAt: AFTER })]);
    expect(closedAfter(first.history, "2026-11-28", null, MEETING_SET_UP, NOW)?.ruleId).toBe("week:w1");
  });

  it("reads a Class's own week for its Saturdays", () => {
    const own = setUp([], [week({ id: "w1", saturdays: "all" }), week({ id: "w-c4", classLevelId: C4, saturdays: "none", createdAt: AFTER })]);
    expect(closedAfter(own.history, "2026-11-21", [C4], MEETING_SET_UP, NOW)?.ruleId).toBe("week:w-c4");
    expect(closedAfter(own.history, "2026-11-21", null, MEETING_SET_UP, NOW)).toBeNull();
  });

  it("follows a Saturday from the school's week to a Class's own and back", () => {
    // Class 4 gets its own week that keeps the same Saturdays off: nothing changed for the test.
    const same = setUp([], [week({ id: "w1" }), week({ id: "w-c4", classLevelId: C4, createdAt: AFTER })]);
    expect(closedAfter(same.history, "2026-11-14", [C4], JUNE, NOW)).toBeNull();
    // Class 4's own week, every Saturday open, is removed, and the school's week now closes the day.
    const back = setUp([], [week({ id: "w1" }), week({ id: "w-c4", classLevelId: C4, saturdays: "all", removedAt: AFTER })]);
    expect(closedAfter(back.history, "2026-11-14", [C4], JUNE, NOW)).toEqual({ ruleId: "week:w1", since: at(AFTER), why: "Second Saturday" });
  });

  it("asks when a working day on a Saturday off is taken away", () => {
    const removed = setUp([day({ id: "make-up", kind: "open", name: "Make-up day", startsOn: "2026-11-14", endsOn: "2026-11-14", createdAt: BEFORE, removedAt: AFTER })]);
    expect(closedAfter(removed.history, "2026-11-14", null, MEETING_SET_UP, NOW)).toEqual({ ruleId: "week:w1", since: at(AFTER), why: "Second Saturday" });
  });

  it("finds the next school day of any of the Classes, up to a last day", () => {
    const { calendars } = setUp([day({ id: "diwali", startsOn: "2026-11-27", endsOn: "2026-11-30" })]);
    expect(openForAny(calendars, "2026-11-27", null)).toBe(false);
    expect(nextOpenDay(calendars, "2026-11-27", null, "2026-12-31")).toBe("2026-12-01");
    expect(nextOpenDay(calendars, "2026-11-26", [C4], "2026-12-31")).toBe("2026-12-01");
    expect(nextOpenDay(calendars, "2026-11-26", [C4], "2026-11-30")).toBeNull();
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

describe("a meeting on a day the calendar later closes", () => {
  // A school open every Saturday, and a break over two Saturdays of the weekly class, added after it was set up.
  const OPEN_SATURDAYS = [week({ id: "w1", saturdays: "all" })];
  const { history } = setUp([day({ id: "break", name: "Winter break", startsOn: "2026-11-27", endsOn: "2026-12-06" })], OPEN_SATURDAYS);

  it("raises one card for the organiser with every day the closure closes", () => {
    const cards = meetingCards([meeting()], history, TODAY, NOW, new Set());
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ key: datedKey("meeting", "m1", { ruleId: "break", since: AFTER }), meetingId: "m1", ruleId: "break", days: ["2026-11-28", "2026-12-05"] });
  });

  it.each([
    ["someone else's meeting", meeting({ mine: false })],
    ["a meeting set up after the break was on the calendar", meeting({ invitedAt: "2026-11-21T06:00:00Z" })],
    ["a meeting changed after the break was on the calendar", meeting({ changedAt: "2026-11-21T06:00:00Z" })],
    ["a meeting cancelled as a whole", meeting({ cancelledAt: "2026-11-22T06:00:00Z" })],
    ["a meeting whose days are each cancelled", meeting({ daysOff: [{ on: "2026-11-28", at: AFTER }, { on: "2026-12-05", at: AFTER }] })],
    ["a meeting whose organiser leaves before", meeting({ organiserLeftOn: "2026-11-26" })],
  ])("raises nothing for %s", (_, m) => {
    expect(meetingCards([m], history, TODAY, NOW, new Set())).toEqual([]);
  });

  it("leaves out a Saturday the school's week had off before the class was set up", () => {
    const offAlready = setUp([day({ id: "break", name: "Winter break", startsOn: "2026-11-27", endsOn: "2026-12-06" })]);
    // The fourth Saturday, 28 November, was off already; the first, 5 December, was a school day.
    expect(meetingCards([meeting()], offAlready.history, TODAY, NOW, new Set())[0]?.days).toEqual(["2026-12-05"]);
  });

  it("leaves out a day already cancelled, and a day already begun", () => {
    const oneOff = meetingCards([meeting({ daysOff: [{ on: "2026-11-28", at: AFTER }] })], history, TODAY, NOW, new Set());
    expect(oneOff[0]?.days).toEqual(["2026-12-05"]);
    const started = meetingCards([meeting()], history, "2026-11-28", new Date("2026-11-28T10:45:00Z"), new Set());
    expect(started[0]?.days).toEqual(["2026-12-05"]);
  });

  it("leaves out a card the organiser kept, and asks again for a later closure", () => {
    const kept = new Set([datedKey("meeting", "m1", { ruleId: "break", since: AFTER })]);
    expect(meetingCards([meeting()], history, TODAY, NOW, kept)).toEqual([]);
    const more = setUp(
      [day({ id: "break", name: "Winter break", startsOn: "2026-11-27", endsOn: "2026-12-06" }), day({ id: "rain", name: "Heavy rain", startsOn: "2026-12-12", endsOn: "2026-12-12" })],
      OPEN_SATURDAYS,
    );
    expect(meetingCards([meeting()], more.history, TODAY, NOW, kept).map((c) => c.ruleId)).toEqual(["rain"]);
  });

  it("asks again about a day the same break closes later, after a Keep of the days it closed first", () => {
    // A Winter break over December, with a working Saturday on 19 December that is taken away later.
    const later = setUp(
      [
        day({ id: "winter", name: "Winter break", startsOn: "2026-12-01", endsOn: "2026-12-31", createdAt: "2026-11-10T06:00:00Z" }),
        day({ id: "working", kind: "open", name: "Working Saturday", startsOn: "2026-12-19", endsOn: "2026-12-19", createdAt: BEFORE, removedAt: AFTER }),
      ],
      OPEN_SATURDAYS,
    );
    const first = datedKey("meeting", "m1", { ruleId: "winter", since: "2026-11-10T06:00:00Z" });
    const cards = meetingCards([meeting()], later.history, TODAY, NOW, new Set([first]));
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ key: datedKey("meeting", "m1", { ruleId: "winter", since: AFTER }), ruleId: "winter", days: ["2026-12-19"] });
  });

  it("withdraws the card once the closure is taken back", () => {
    const takenBack = setUp([day({ id: "break", name: "Winter break", startsOn: "2026-11-27", endsOn: "2026-12-06", removedAt: "2026-11-22T06:00:00Z" })], OPEN_SATURDAYS);
    expect(meetingCards([meeting()], takenBack.history, TODAY, NOW, new Set())).toEqual([]);
  });
});

function test(over: Partial<UpcomingTest> = {}): UpcomingTest {
  return { testId: "t1", name: "Unit test 2", groupLabel: "Maths, 4-A", conductedOn: "2026-11-27", marksDueOn: "2026-12-04", classLevelIds: [C4], addedAt: MEETING_SET_UP, ...over };
}

describe("a test on a day the calendar later closes", () => {
  const { calendars, history } = setUp([day({ id: "diwali" })]);

  it("proposes the group's next school day, keeping a Marks due by that still comes after it", () => {
    expect(testCards([test()], calendars, history, TODAY, NOW, new Set())).toEqual([
      expect.objectContaining({ key: datedKey("test", "t1", { ruleId: "diwali", since: AFTER }, "2026-11-27"), on: "2026-11-27", moveTo: "2026-11-30", marksDueAfter: "2026-12-04" }),
    ]);
  });

  it("clears a Marks due by that would fall before the new day", () => {
    expect(testCards([test({ marksDueOn: "2026-11-27" })], calendars, history, TODAY, NOW, new Set())[0]?.marksDueAfter).toBeNull();
  });

  it.each([
    ["a test added after the closure", test({ addedAt: "2026-11-21T06:00:00Z" })],
    ["a test already held", test({ conductedOn: "2026-11-20" })],
    ["a test of a Class still open that day", test({ classLevelIds: [C4, C5] })],
  ])("raises nothing for %s", (_, t) => {
    const partial = setUp([day({ id: "diwali", wholeSchool: false, classLevelIds: [C4] })]);
    expect(testCards([t], partial.calendars, partial.history, TODAY, NOW, new Set())).toEqual([]);
  });

  it("asks for a date when no school day comes within a month, and leaves out a kept card", () => {
    const long = setUp([day({ id: "summer", name: "Summer break", startsOn: "2026-11-27", endsOn: "2027-01-10" })]);
    const card = testCards([test()], long.calendars, long.history, TODAY, NOW, new Set())[0];
    expect(card?.moveTo).toBeNull();
    expect(card?.marksDueAfter).toBe("2026-12-04");
    expect(MOVE_WITHIN_DAYS).toBe(30);
    expect(testCards([test()], calendars, history, TODAY, NOW, new Set([datedKey("test", "t1", { ruleId: "diwali", since: AFTER }, "2026-11-27")]))).toEqual([]);
  });

  it("asks again about a test moved to another day of the break, after a Keep of its first day", () => {
    const winter = setUp([day({ id: "winter", name: "Winter break", startsOn: "2026-12-01", endsOn: "2026-12-31", createdAt: "2026-11-10T06:00:00Z" })]);
    const closure = { ruleId: "winter", since: "2026-11-10T06:00:00Z" };
    const kept = new Set([datedKey("test", "t1", closure, "2026-12-03")]);
    expect(testCards([test({ conductedOn: "2026-12-03" })], winter.calendars, winter.history, TODAY, NOW, kept)).toEqual([]);
    expect(testCards([test({ conductedOn: "2026-12-17" })], winter.calendars, winter.history, TODAY, NOW, kept)).toEqual([
      expect.objectContaining({ key: datedKey("test", "t1", closure, "2026-12-17"), on: "2026-12-17" }),
    ]);
  });

  it("never proposes a day after the test's session ends", () => {
    const yearEnd = setUp([day({ id: "year-end", name: "Year end", startsOn: "2027-03-31", endsOn: "2027-03-31" })]);
    const card = testCards([test({ conductedOn: "2027-03-31", marksDueOn: null })], yearEnd.calendars, yearEnd.history, TODAY, NOW, new Set())[0];
    expect(card?.on).toBe("2027-03-31");
    expect(card?.moveTo).toBeNull();
  });
});
