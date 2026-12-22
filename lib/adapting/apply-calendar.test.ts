import { describe, expect, it } from "vitest";
import { CALENDAR_WORDS, calendarToAdd, type CalendarHeld, type DayHeld, type PlannerRead } from "./apply-calendar";
import type { CalendarProposal, ProposedDay } from "./proposals";

// Sunrise School's year planner set against the school's calendar as it stands: which days go in, and what the team is told.

const VIII = { id: "row-8", name: "Class VIII" };
const IV = { id: "row-4", name: "Class IV" };
const CLASSES = [IV, VIII];
const CLASS_OF = new Map([
  ["class-4", IV.id],
  ["class-8", VIII.id],
]);

const day = (over: Partial<ProposedDay> & Pick<ProposedDay, "name" | "startsOn">): ProposedDay => ({ kind: "closed", endsOn: over.startsOn, wholeSchool: true, classes: [], flags: [], note: null, noClasses: false, ...over });
const DIWALI = day({ name: "Diwali break", startsOn: "2026-11-06", endsOn: "2026-11-10" });
const EXAMS = day({ kind: "exam", name: "Half-yearly exams", startsOn: "2026-09-14", endsOn: "2026-09-25", wholeSchool: false, classes: ["class-8"] });
const ANNUAL = day({ kind: "event", name: "Annual Day", startsOn: "2026-12-12" });

const planner = (days: ProposedDay[], over: Partial<CalendarProposal> = {}): CalendarProposal => ({
  kind: "calendar",
  session: { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" },
  saturdays: "second_fourth_off",
  days,
  left: 0,
  ...over,
});
const held = (over: Partial<CalendarHeld> = {}): CalendarHeld => ({ session: "2026-27", saturdays: null, days: [], changed: [], classes: CLASSES, ...over });
const there = (d: ProposedDay, over: Partial<DayHeld> = {}): DayHeld => ({ kind: d.kind, name: d.name, startsOn: d.startsOn, endsOn: d.endsOn, wholeSchool: d.wholeSchool, classLevelIds: d.classes.map((c) => CLASS_OF.get(c)!), ...over });

/** A planner read when the case's student list held both Classes. */
const told = (p: CalendarProposal, classOf: PlannerRead["classOf"] = CLASS_OF): PlannerRead => ({ planner: p, classOf });

describe("which days of a year planner go into the school's calendar", () => {
  it("starts the calendar with the planner's Saturdays and every day, an exam week only for its Class", () => {
    const out = calendarToAdd([told(planner([EXAMS, DIWALI]))], held());
    expect(out.saturdays).toBe("second_fourth_off");
    expect(out.days).toEqual([
      { kind: "exam", name: "Half-yearly exams", startsOn: "2026-09-14", endsOn: "2026-09-25", wholeSchool: false, classLevelIds: ["row-8"] },
      { kind: "closed", name: "Diwali break", startsOn: "2026-11-06", endsOn: "2026-11-10", wholeSchool: true, classLevelIds: [] },
    ]);
    expect(out.notes).toEqual([]);
  });

  it("adds no day the calendar has already, and keeps the Saturdays the admin set, saying where the planner differs", () => {
    const out = calendarToAdd([told(planner([DIWALI, ANNUAL]))], held({ saturdays: "none", days: [there(DIWALI)] }));
    expect(out.saturdays).toBeNull();
    expect(out.days.map((d) => d.name)).toEqual(["Annual Day"]);
    expect(out.notes).toEqual([CALENDAR_WORDS.saturdays("2026-27", "none", "second_fourth_off"), CALENDAR_WORDS.already(1)]);
  });

  it("says nothing about Saturdays that are the same, or that the planner does not give", () => {
    for (const saturdays of ["none", null] as const) expect(calendarToAdd([told(planner([], { saturdays }))], held({ saturdays: "none" }))).toEqual({ saturdays: null, days: [], notes: [] });
  });

  it("names a day whose dates the calendar gives another name, so a second event of that day is not lost", () => {
    const fair = day({ kind: "event", name: "Science fair", startsOn: "2026-12-12" });
    const out = calendarToAdd([told(planner([fair]))], held({ saturdays: "none", days: [there(ANNUAL)] }));
    expect(out.days).toEqual([]);
    expect(out.notes).toContain("The calendar already has Annual Day on 12 December 2026, so Science fair was not added: if it is a day of its own, the admin adds it on the Calendar page.");
  });

  it("takes Class VIII's exam week as new where the calendar has only Class IV's on the same dates", () => {
    const out = calendarToAdd([told(planner([EXAMS]))], held({ saturdays: "second_fourth_off", days: [there(EXAMS, { classLevelIds: [IV.id] })] }));
    expect(out.days.map((d) => d.classLevelIds)).toEqual([[VIII.id]]);
  });

  it("waits, whole, where neither the planner nor the school says which Saturdays are off", () => {
    const out = calendarToAdd([told(planner([DIWALI], { saturdays: null }))], held());
    expect(out).toEqual({ saturdays: null, days: [], notes: [CALENDAR_WORDS.noSaturdays("2026-27")] });
  });

  it("leaves out a day for a Class Rahat does not have, and names it", () => {
    const picnic = day({ kind: "event", name: "Class XII farewell", startsOn: "2027-02-06", wholeSchool: false, classes: [], flags: ["classes"], noClasses: true });
    const outing = day({ kind: "event", name: "Class XI outing", startsOn: "2027-01-16", wholeSchool: false, classes: ["class-11"] });
    const out = calendarToAdd([told(planner([picnic, outing, DIWALI]))], held());
    expect(out.days.map((d) => d.name)).toEqual(["Diwali break"]);
    expect(out.notes).toEqual([CALENDAR_WORDS.noClasses(["Class XII farewell (6 February 2027)", "Class XI outing (16 January 2027)"])]);
  });

  it("says where a day is in only for some of the Classes the planner names", () => {
    const flagged = { ...EXAMS, flags: ["classes" as const] };
    const partly = day({ kind: "ptm", name: "PTM", startsOn: "2026-10-10", wholeSchool: false, classes: ["class-4", "class-11"] });
    const out = calendarToAdd([told(planner([flagged, partly]))], held());
    expect(out.days.map((d) => d.classLevelIds)).toEqual([[VIII.id], [IV.id]]);
    expect(out.notes).toEqual([CALENDAR_WORDS.someClasses(["Half-yearly exams (14 September to 25 September 2026) for Class VIII", "PTM (10 October 2026) for Class IV"])]);
  });

  it("does not add again a day the school moved or took off after the plan put it there", () => {
    const moved = there(DIWALI, { startsOn: "2026-11-07", endsOn: "2026-11-11" });
    const out = calendarToAdd([told(planner([DIWALI, ANNUAL]))], held({ saturdays: "second_fourth_off", days: [moved], changed: [there(DIWALI)] }));
    expect(out.days.map((d) => d.name)).toEqual(["Annual Day"]);
    expect(out.notes).toEqual([CALENDAR_WORDS.changed(["Diwali break (6 November to 10 November 2026)"])]);
  });

  it("says how many lines of the planner were left out when it was read", () => {
    expect(calendarToAdd([told(planner([DIWALI], { left: 2 }))], held()).notes).toEqual([CALENDAR_WORDS.left(2)]);
  });

  it("takes the Saturdays from the holiday list for the days of an exam date sheet that says nothing about them", () => {
    const out = calendarToAdd([told(planner([EXAMS], { saturdays: null })), told(planner([DIWALI]))], held());
    expect(out.saturdays).toBe("second_fourth_off");
    expect(out.days.map((d) => d.name)).toEqual(["Half-yearly exams", "Diwali break"]);
    expect(out.notes).toEqual([]);
  });

  it("takes the newest of two planners that differ on the Saturdays, and tells the team to ask the school", () => {
    const out = calendarToAdd([told(planner([], { saturdays: "all" })), told(planner([]))], held());
    expect(out.saturdays).toBe("second_fourth_off");
    expect(out.notes).toEqual([CALENDAR_WORDS.twoSaturdays("2026-27", "second_fourth_off", "all")]);
  });

  it("adds a day two planners both have once, and names one they call by different names", () => {
    const fair = day({ kind: "event", name: "Science fair", startsOn: "2026-12-12" });
    const out = calendarToAdd([told(planner([DIWALI, ANNUAL])), told(planner([DIWALI, fair]))], held());
    expect(out.days.map((d) => d.name)).toEqual(["Diwali break", "Annual Day"]);
    expect(out.notes).toEqual([CALENDAR_WORDS.otherName("Annual Day", "Science fair", "12 December 2026")]);
  });

  it("tells the team to look over the days of a planner read before Rahat knew all the school's Classes", () => {
    const study = day({ name: "Class X study leave", startsOn: "2027-02-01", endsOn: "2027-02-15" });
    expect(calendarToAdd([told(planner([study]), new Map())], held()).notes).toEqual([CALENDAR_WORDS.untold(null)]);
    const onlyIV = new Map([["class-4", IV.id]]);
    expect(calendarToAdd([told(planner([study]), onlyIV)], held()).notes).toEqual([
      "The year planner was read before Rahat knew Class VIII, so a day meant for some Classes only may be in the calendar for the whole school: look over its days on the Calendar page.",
    ]);
    // With no day for the whole school there is nothing to look over.
    expect(calendarToAdd([told(planner([day({ name: "Class IV picnic", startsOn: "2027-01-09", wholeSchool: false, classes: ["class-4"] })]), onlyIV)], held()).notes).toEqual([]);
  });
});
