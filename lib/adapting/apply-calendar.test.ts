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

  it("gives the same warning where the school has no Classes in Rahat at all", () => {
    const study = day({ name: "Class X study leave", startsOn: "2027-02-01", endsOn: "2027-02-15" });
    const out = calendarToAdd([told(planner([study]), new Map())], held({ classes: [] }));
    expect(out.days.map((d) => d.name)).toEqual(["Class X study leave"]);
    expect(out.notes).toEqual([
      "The year planner was read before Rahat knew the school's Classes, so a day meant for some Classes only may be in the calendar for the whole school: look over its days on the Calendar page.",
    ]);
  });
});

describe("a day of the year planner the school has on other dates or for other Classes", () => {
  const PTM = day({ kind: "ptm", name: "PTM", startsOn: "2026-10-10", wholeSchool: false, classes: ["class-4", "class-8"] });
  const SPORTS = day({ kind: "event", name: "Sports Day", startsOn: "2026-12-12" });
  const mine = (days: DayHeld[], changed: DayHeld[] = []) => held({ saturdays: "second_fourth_off", days, changed });
  const lines = (out: { days: readonly DayHeld[] }) => out.days.map((d) => `${d.name} ${d.startsOn} ${d.wholeSchool ? "whole school" : d.classLevelIds.join(" ")}`);

  it("keeps the school's Diwali break of 7 to 11 November where the planner says 6 to 10 November, and tells the team", () => {
    const out = calendarToAdd([told(planner([DIWALI]))], mine([there(DIWALI, { startsOn: "2026-11-07", endsOn: "2026-11-11" })]));
    expect(out.days).toEqual([]);
    expect(out.notes).toEqual([
      "The calendar already has Diwali break on 7 November to 11 November 2026, and the year planner says 6 November to 10 November 2026: the calendar stays as it is. If the planner's is a day of its own, the admin adds it on the Calendar page.",
    ]);
  });

  it("puts Sports Day in once, on the newest planner's 19 December, where an older one says 12 December, and tells the team to ask", () => {
    const out = calendarToAdd([told(planner([SPORTS, DIWALI])), told(planner([{ ...SPORTS, startsOn: "2026-12-19", endsOn: "2026-12-19" }]))], held());
    expect(lines(out)).toEqual(["Diwali break 2026-11-06 whole school", "Sports Day 2026-12-19 whole school"]);
    expect(out.notes).toEqual([
      "The school's year planners of 2026-27 do not agree on Sports Day: the newest reading says 19 December 2026, which is in the calendar, and another says 12 December 2026. Ask the school which is right.",
    ]);
  });

  it("adds a PTM the calendar has for Class IV only for Class VIII, so no parent sees it twice", () => {
    const has = there(PTM, { classLevelIds: [IV.id] });
    const out = calendarToAdd([told(planner([PTM]))], mine([has]));
    expect(lines(out)).toEqual(["PTM 2026-10-10 row-8"]);
    expect(out.notes).toEqual([CALENDAR_WORDS.onlyFor(["PTM (10 October 2026) for Class VIII"])]);
    // The same where the planner gives the PTM to the whole school, and where Class IV's is a week later.
    const everyone = calendarToAdd([told(planner([{ ...PTM, wholeSchool: true, classes: [] }]))], mine([has]));
    expect(lines(everyone)).toEqual(["PTM 2026-10-10 row-8"]);
    const later = calendarToAdd([told(planner([PTM]))], mine([{ ...has, startsOn: "2026-10-17", endsOn: "2026-10-17" }]));
    expect(lines(later)).toEqual(["PTM 2026-10-10 row-8"]);
    expect(later.notes).toEqual([CALENDAR_WORDS.moved("PTM", "17 October 2026", "10 October 2026", " for Class IV"), CALENDAR_WORDS.onlyFor(["PTM (10 October 2026) for Class VIII"])]);
  });

  it("adds nothing where each of the school's Classes has the planner's whole-school day already", () => {
    const out = calendarToAdd([told(planner([{ ...PTM, wholeSchool: true, classes: [] }]))], mine([there(PTM)]));
    expect(out).toEqual({ saturdays: null, days: [], notes: [CALENDAR_WORDS.already(1)] });
  });

  it("does not put back a day the school took off when the planner is read again with its Classes or another spelling", () => {
    const off = [there(DIWALI), there(PTM, { classLevelIds: [IV.id] })];
    const forVIII = { ...DIWALI, wholeSchool: false, classes: ["class-8"] };
    expect(calendarToAdd([told(planner([forVIII]))], mine([], off))).toEqual({ saturdays: null, days: [], notes: [CALENDAR_WORDS.changed(["Diwali break (6 November to 10 November 2026) for Class VIII"])] });
    const spelled = calendarToAdd([told(planner([{ ...DIWALI, name: "Deepavali holidays" }]))], mine([], off));
    expect(spelled).toEqual({ saturdays: null, days: [], notes: [CALENDAR_WORDS.changed(["Deepavali holidays (6 November to 10 November 2026), then called Diwali break"])] });
    // Class IV's PTM was taken off, and Class VIII never had it.
    const both = calendarToAdd([told(planner([PTM]))], mine([], off));
    expect(lines(both)).toEqual(["PTM 2026-10-10 row-8"]);
    expect(both.notes).toEqual([CALENDAR_WORDS.changed(["PTM (10 October 2026) for Class IV"]), CALENDAR_WORDS.onlyFor(["PTM (10 October 2026) for Class VIII"])]);
  });

  it("puts in both PTMs of a year, July's and October's, and takes only one moved by a week for the same", () => {
    const july = { ...PTM, startsOn: "2026-07-11", endsOn: "2026-07-11" };
    expect(lines(calendarToAdd([told(planner([july, PTM]))], held()))).toEqual(["PTM 2026-07-11 row-4 row-8", "PTM 2026-10-10 row-4 row-8"]);
    const october = calendarToAdd([told(planner([july, PTM]))], mine([there(july)]));
    expect(lines(october)).toEqual(["PTM 2026-10-10 row-4 row-8"]);
    expect(october.notes).toEqual([CALENDAR_WORDS.already(1)]);
    const moved = calendarToAdd([told(planner([july, PTM]))], mine([there(july, { startsOn: "2026-07-18", endsOn: "2026-07-18" })]));
    expect(lines(moved)).toEqual(["PTM 2026-10-10 row-4 row-8"]);
    expect(moved.notes).toEqual([CALENDAR_WORDS.moved("PTM", "18 July 2026", "11 July 2026", " for Class IV and Class VIII")]);
    // The second term's planner has only December's, and the calendar both of the first term's.
    const december = { ...PTM, startsOn: "2026-12-05", endsOn: "2026-12-05" };
    expect(lines(calendarToAdd([told(planner([december]))], mine([there(july), there(PTM)])))).toEqual(["PTM 2026-12-05 row-4 row-8"]);
  });

  it("puts the Science fair in on the day of Annual Day where the planner has both, and the school has or took off only Annual Day", () => {
    const fair = { ...ANNUAL, name: "Science fair" };
    const has = calendarToAdd([told(planner([ANNUAL, fair]))], mine([there(ANNUAL)]));
    expect(lines(has)).toEqual(["Science fair 2026-12-12 whole school"]);
    expect(has.notes).toEqual([CALENDAR_WORDS.already(1)]);
    const off = calendarToAdd([told(planner([ANNUAL, fair]))], mine([], [there(ANNUAL)]));
    expect(lines(off)).toEqual(["Science fair 2026-12-12 whole school"]);
    expect(off.notes).toEqual([CALENDAR_WORDS.changed(["Annual Day (12 December 2026)"])]);
  });

  it("puts in a second PTM a week after one the calendar has, where the planner has both", () => {
    const next = { ...PTM, startsOn: "2026-10-17", endsOn: "2026-10-17" };
    expect(lines(calendarToAdd([told(planner([PTM, next]))], mine([there(PTM)])))).toEqual(["PTM 2026-10-17 row-4 row-8"]);
  });

  it("takes exams written paper by paper and as one stretch of days for the same, in the calendar or on an older planner", () => {
    const papers = ["2026-09-14", "2026-09-17", "2026-09-21"].map((on) => ({ ...EXAMS, startsOn: on, endsOn: on }));
    const out = calendarToAdd([told(planner([EXAMS]))], mine(papers.map((p) => there(p))));
    expect(out.days).toEqual([]);
    expect(out.notes).toEqual([CALENDAR_WORDS.moved("Half-yearly exams", "14 September 2026, 17 September 2026 and 21 September 2026", "14 September to 25 September 2026", " for Class VIII")]);
    expect(lines(calendarToAdd([told(planner(papers)), told(planner([EXAMS]))], held()))).toEqual(["Half-yearly exams 2026-09-14 row-8"]);
  });

  it("puts a PTM in once for the whole school where an older planner has it for Class IV only", () => {
    const out = calendarToAdd([told(planner([{ ...PTM, classes: ["class-4"] }])), told(planner([{ ...PTM, wholeSchool: true, classes: [] }]))], held());
    expect(lines(out)).toEqual(["PTM 2026-10-10 whole school"]);
    expect(out.notes).toEqual([]);
  });

  it("names the Class whose PTM is on another date, and does not count the day as already there", () => {
    const out = calendarToAdd([told(planner([PTM]))], mine([there(PTM, { classLevelIds: [IV.id] }), there(PTM, { classLevelIds: [VIII.id], startsOn: "2026-10-17", endsOn: "2026-10-17" })]));
    expect(out).toEqual({ saturdays: null, days: [], notes: [CALENDAR_WORDS.moved("PTM", "17 October 2026", "10 October 2026", " for Class VIII")] });
  });

  it("takes Class VIII's exam dates from its newer date sheet, and leaves the year planner's to the other Classes", () => {
    const everyone = { ...EXAMS, wholeSchool: true, classes: [] };
    const sheet = { ...EXAMS, startsOn: "2026-09-16", endsOn: "2026-09-28" };
    const out = calendarToAdd([told(planner([everyone])), told(planner([sheet], { saturdays: null }))], held());
    expect(lines(out)).toEqual(["Half-yearly exams 2026-09-14 row-4", "Half-yearly exams 2026-09-16 row-8"]);
    expect(out.notes).toEqual([CALENDAR_WORDS.twoDates("2026-27", "Half-yearly exams", "16 September to 28 September 2026", "14 September to 25 September 2026", " for Class VIII")]);
  });

  it("adds a holiday that shares some of its dates with one of another name, and asks the team to look over the two", () => {
    const own = there(DIWALI, { name: "Autumn holidays", startsOn: "2026-11-08", endsOn: "2026-11-14" });
    const out = calendarToAdd([told(planner([DIWALI]))], mine([own]));
    expect(lines(out)).toEqual(["Diwali break 2026-11-06 whole school"]);
    expect(out.notes).toEqual([
      "The calendar has two holidays over some of the same dates, which may be one: Diwali break (6 November to 10 November 2026) and Autumn holidays (8 November to 14 November 2026). Look them over on the Calendar page.",
    ]);
    // Holidays of two different Classes are no one holiday.
    const forVIII = { ...DIWALI, wholeSchool: false, classes: ["class-8"] };
    expect(calendarToAdd([told(planner([forVIII]))], mine([{ ...own, wholeSchool: false, classLevelIds: [IV.id] }])).notes).toEqual([]);
  });
});
