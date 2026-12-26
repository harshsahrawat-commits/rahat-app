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
  const on = (d: ProposedDay, date: string): ProposedDay => ({ ...d, startsOn: date, endsOn: date });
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
    const ask = "The school's year planners of 2026-27 do not agree on Sports Day: the newest reading says 19 December 2026, which is in the calendar, and another says 12 December 2026. Ask the school which is right.";
    expect(out.notes).toEqual([ask]);
    // A school with no Classes in Rahat yet is asked the same.
    const early = calendarToAdd([told(planner([SPORTS])), told(planner([on(SPORTS, "2026-12-19")]))], held({ classes: [] }));
    expect(early.notes).toContain(ask);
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

  it("puts in July's PTM and December's where each is on its own term's planner, or July's is in the calendar already", () => {
    const [july, december] = [on(PTM, "2026-07-11"), on(PTM, "2026-12-05")];
    const both = ["PTM 2026-07-11 row-4 row-8", "PTM 2026-12-05 row-4 row-8"];
    const terms = calendarToAdd([told(planner([july])), told(planner([december]))], held());
    expect(lines(terms)).toEqual(both);
    expect(terms.notes).toEqual([
      "PTM is in the calendar on 11 July 2026 and 5 December 2026, as days of their own. If one of them is an old date, the admin takes it off on the Calendar page.",
    ]);
    const has = calendarToAdd([told(planner([december]))], mine([there(july)]));
    expect(lines(has)).toEqual([both[1]]);
    expect(has.notes).toEqual(terms.notes);
    // A planner for each of three terms, and one planner that has the PTM twice itself.
    const three = calendarToAdd([told(planner([july])), told(planner([PTM])), told(planner([december]))], held());
    expect(lines(three)).toEqual([both[0], "PTM 2026-10-10 row-4 row-8", both[1]]);
    expect(three.notes).toEqual([CALENDAR_WORDS.againOn("PTM", ["11 July 2026", "10 October 2026", "5 December 2026"])]);
    expect(calendarToAdd([told(planner([july, PTM])), told(planner([december]))], held()).notes).toEqual([]);
  });

  it("tells the team of October's PTM where a planner that has July's and December's has moved it by three weeks or dropped it", () => {
    const year = (...dates: string[]) => dates.map((date) => on(PTM, date));
    const [old, moved] = [year("2026-07-11", "2026-10-10", "2026-12-05"), year("2026-07-11", "2026-10-31", "2026-12-05")];
    const all = CALENDAR_WORDS.againOn("PTM", ["11 July 2026", "10 October 2026", "31 October 2026", "5 December 2026"]);
    const planners = calendarToAdd([told(planner(old)), told(planner(moved))], held());
    expect(planners.days.map((d) => d.startsOn).sort()).toEqual(["2026-07-11", "2026-10-10", "2026-10-31", "2026-12-05"]);
    expect(planners.notes).toEqual([all]);
    // The admin has the older three.
    const has = calendarToAdd([told(planner(moved))], mine(old.map((d) => there(d))));
    expect(lines(has)).toEqual(["PTM 2026-10-31 row-4 row-8"]);
    expect(has.notes).toEqual([CALENDAR_WORDS.already(2), all]);
    // July's, with none before it, moved by four weeks.
    const first = calendarToAdd([told(planner(old)), told(planner(year("2026-08-08", "2026-10-10", "2026-12-05")))], held());
    expect(first.notes).toEqual([CALENDAR_WORDS.againOn("PTM", ["11 July 2026", "8 August 2026", "10 October 2026", "5 December 2026"])]);
    // The newer planner has one PTM in October, on a day between the older one's two.
    const between = calendarToAdd([told(planner(year("2026-07-11", "2026-10-10", "2026-10-20", "2026-12-05"))), told(planner(year("2026-07-11", "2026-10-14", "2026-12-05")))], held());
    expect(between.notes).toEqual([
      CALENDAR_WORDS.twoDates("2026-27", "PTM", "14 October 2026", "10 October 2026", " for Class IV and Class VIII"),
      CALENDAR_WORDS.againOn("PTM", ["11 July 2026", "14 October 2026", "20 October 2026", "5 December 2026"]),
    ]);
    // Dropped by the newer planner, or by the only one where the admin has it.
    const three = CALENDAR_WORDS.againOn("PTM", ["11 July 2026", "10 October 2026", "5 December 2026"]);
    expect(calendarToAdd([told(planner(old)), told(planner(year("2026-07-11", "2026-12-05")))], held()).notes).toEqual([three]);
    expect(calendarToAdd([told(planner(year("2026-07-11", "2026-12-05")))], mine([there(old[1]!)])).notes).toEqual([three]);
  });

  it("asks nothing about a PTM the newest planner has beside all the others, or where each planner is for one half of the year", () => {
    const year = (...dates: string[]) => dates.map((date) => on(PTM, date));
    const [two, all] = [year("2026-07-11", "2026-12-05"), year("2026-07-11", "2026-10-10", "2026-12-05")];
    expect(calendarToAdd([told(planner(two)), told(planner(all))], held()).notes).toEqual([]);
    expect(calendarToAdd([told(planner(all))], mine(two.map((d) => there(d)))).notes).toEqual([CALENDAR_WORDS.already(2)]);
    expect(calendarToAdd([told(planner(year("2026-07-11", "2026-10-10"))), told(planner(year("2026-12-05", "2027-02-13")))], held()).notes).toEqual([]);
    // A PTM moved by a week is told as moved, and not a second time.
    const week = calendarToAdd([told(planner(all)), told(planner(year("2026-07-11", "2026-10-17", "2026-12-05")))], held());
    expect(week.notes).toEqual([CALENDAR_WORDS.twoDates("2026-27", "PTM", "17 October 2026", "10 October 2026", " for Class IV and Class VIII")]);
    const kept = calendarToAdd([told(planner(year("2026-07-11", "2026-10-17", "2026-12-05")))], mine([there(all[1]!)]));
    expect(kept.notes).toEqual([CALENDAR_WORDS.moved("PTM", "10 October 2026", "17 October 2026", " for Class IV and Class VIII")]);
  });

  it("asks nothing about a PTM the newest planner has for the whole school in July and names Class by Class in August", () => {
    const ptm = (date: string, classes: string[] = []) => ({ ...on(PTM, date), wholeSchool: classes.length === 0, classes });
    const newest = planner([ptm("2026-07-25"), ptm("2026-08-30", ["class-4", "class-8"])]);
    const planners = calendarToAdd([told(planner([ptm("2026-08-30")])), told(newest)], held());
    expect(planners.days.map((d) => d.startsOn).sort()).toEqual(["2026-07-25", "2026-08-30"]);
    expect(planners.notes).toEqual([]);
    // The calendar has August's for the whole school.
    const has = calendarToAdd([told(newest)], mine([there({ ...PTM, startsOn: "2026-08-30", endsOn: "2026-08-30" }, { wholeSchool: true, classLevelIds: [] })]));
    expect(has.days.map((d) => d.startsOn)).toEqual(["2026-07-25"]);
    expect(has.notes).toEqual([CALENDAR_WORDS.already(1)]);
  });

  it("does not say that August's PTM was not added where Class VIII gets it and Class IV has a newer date", () => {
    const ptm = (date: string, classes: string[] = []) => ({ ...on(PTM, date), wholeSchool: classes.length === 0, classes });
    const out = calendarToAdd([told(planner([ptm("2026-07-24")])), told(planner([ptm("2026-07-11", ["class-4", "class-8"]), ptm("2026-08-04")])), told(planner([ptm("2026-07-01"), ptm("2026-07-29", ["class-4"])]))], held());
    expect(lines(out)).toEqual(["PTM 2026-08-04 row-8", "PTM 2026-07-01 whole school", "PTM 2026-07-29 row-4"]);
    const not = (newest: string, older: string, who: string) => CALENDAR_WORDS.twoDates("2026-27", "PTM", newest, older, ` for ${who}`);
    // Nor does it ask twice about July's where the newer planner has it for each Class on the 11th.
    const two = calendarToAdd([told(planner([ptm("2026-07-24")])), told(planner([ptm("2026-07-11", ["class-4", "class-8"]), ptm("2026-08-04")]))], held());
    expect(two.notes).toEqual([not("11 July 2026", "24 July 2026", "Class IV and Class VIII")]);
    expect(out.notes).toEqual([
      not("1 July 2026", "11 July 2026", "Class IV and Class VIII"),
      not("1 July 2026", "24 July 2026", "Class IV and Class VIII"),
      not("29 July 2026", "4 August 2026", "Class IV"),
    ]);
  });

  it("names both PTMs the calendar has within two weeks of the planner's one", () => {
    const out = calendarToAdd([told(planner([on(PTM, "2026-10-23")]))], mine([there(on(PTM, "2026-10-14")), there(on(PTM, "2026-11-01"))]));
    expect(out.days).toEqual([]);
    expect(out.notes).toEqual([CALENDAR_WORDS.moved("PTM", "14 October 2026 and 1 November 2026", "23 October 2026", " for Class IV and Class VIII")]);
    // Also where the later of the two is nearer to a PTM the planner and the calendar both have.
    const both = calendarToAdd([told(planner([on(PTM, "2026-10-23"), on(PTM, "2026-11-05")]))], mine(["2026-10-14", "2026-11-01", "2026-11-05"].map((date) => there(on(PTM, date)))));
    expect(both.notes).toContain(CALENDAR_WORDS.moved("PTM", "14 October 2026 and 1 November 2026", "23 October 2026", " for Class IV and Class VIII"));
    // One that shares a date with the planner's is the same day, so the other is not named.
    const exams = calendarToAdd([told(planner([EXAMS]))], mine([there(EXAMS, { endsOn: "2026-09-24" }), there(EXAMS, { startsOn: "2026-10-05", endsOn: "2026-10-09" })]));
    expect(exams.notes).toEqual([CALENDAR_WORDS.moved("Half-yearly exams", "14 September to 24 September 2026", "14 September to 25 September 2026", " for Class VIII")]);
  });

  it("names one date for each unit test of a planner that has them every week, each a day from the calendar's", () => {
    const test = (date: string) => day({ kind: "exam", name: "Unit test", startsOn: date, wholeSchool: false, classes: ["class-8"] });
    const out = calendarToAdd([told(planner(["2026-09-07", "2026-09-14", "2026-09-21"].map(test)))], mine(["2026-09-08", "2026-09-15", "2026-09-22"].map((date) => there(test(date)))));
    expect(out.days).toEqual([]);
    const moved = (inRahat: string, onPlanner: string) => CALENDAR_WORDS.moved("Unit test", inRahat, onPlanner, " for Class VIII");
    expect(out.notes).toEqual([moved("8 September 2026", "7 September 2026"), moved("15 September 2026", "14 September 2026"), moved("22 September 2026", "21 September 2026")]);
    // A date the calendar has is always named, also where another of the planner's days is nearer to it.
    const one = calendarToAdd([told(planner(["2026-09-14", "2026-09-21"].map(test)))], mine([there(test("2026-09-15"))]));
    expect(one.notes).toEqual([moved("15 September 2026", "14 September 2026"), moved("15 September 2026", "21 September 2026")]);
  });

  it("asks about a holiday's or a working day's two dates also where only the school itself, for its staff, has changed from one to the other", () => {
    for (const kind of ["closed", "open"] as const) {
      const founders = (date: string, classes: string[] = []) => ({ ...on(DIWALI, date), kind, name: "Founder's Day", wholeSchool: classes.length === 0, classes });
      const out = calendarToAdd([told(planner([founders("2026-08-17"), founders("2026-08-30", ["class-4", "class-8"])])), told(planner([founders("2026-08-30")]))], held());
      // The 17th is no longer the staff's too, so the team has to know.
      expect(lines(out)).toEqual(["Founder's Day 2026-08-17 row-4 row-8", "Founder's Day 2026-08-30 whole school"]);
      expect(out.notes).toEqual([CALENDAR_WORDS.twoDates("2026-27", "Founder's Day", "30 August 2026", "17 August 2026")]);
    }
  });

  it("says that a holiday's older date is not the school's either where the newer one is left for the admin to settle", () => {
    const founders = (date: string, classes: string[] = []) => ({ ...on(DIWALI, date), name: "Founder's Day", wholeSchool: classes.length === 0, classes });
    const neither = CALENDAR_WORDS.olderDate("2026-27", "Founder's Day", "4 August 2026", "24 July 2026");
    const out = calendarToAdd([told(planner([founders("2026-07-24")])), told(planner([founders("2026-07-11", ["class-4", "class-8"]), founders("2026-08-04")])), told(planner([founders("2026-07-29", ["class-4"])]))], held());
    expect(out.notes).toContain(CALENDAR_WORDS.notWhole("Founder's Day (4 August 2026)", "closed"));
    expect(out.notes).toContain(neither);
    // Not where a Class has the newer date and is asked about the two.
    const some = calendarToAdd([told(planner([founders("2026-08-17"), founders("2026-08-25", ["class-8"])])), told(planner([founders("2026-08-30")]))], mine([there(founders("2026-09-05", ["class-8"]))]));
    expect(lines(some)).toEqual(["Founder's Day 2026-08-17 row-8", "Founder's Day 2026-08-30 row-4"]);
    expect(some.notes.filter((n) => n.includes("17 August"))).toEqual([CALENDAR_WORDS.twoDates("2026-27", "Founder's Day", "30 August 2026", "17 August 2026", " for Class IV")]);
  });

  it("asks which of two dates is old also where the calendar has one of them twice, for the whole school and for the Classes", () => {
    for (const kind of ["closed", "ptm"] as const) {
      const founders = (date: string) => ({ ...on(DIWALI, date), kind, name: "Founder's Day" });
      const twice = [there(founders("2026-09-03")), there(founders("2026-09-03"), { wholeSchool: false, classLevelIds: [IV.id, VIII.id] })];
      const out = calendarToAdd([told(planner([founders("2026-08-15")]))], mine(twice));
      expect(lines(out)).toEqual(["Founder's Day 2026-08-15 whole school"]);
      expect(out.notes).toEqual([CALENDAR_WORDS.againOn("Founder's Day", ["15 August 2026", "3 September 2026"])]);
    }
  });

  it("asks about a PTM on 15 August beside September's where the calendar has that on the 3rd for the whole school and on the 3rd and 4th for the Classes", () => {
    for (const day of [PTM, EXAMS, SPORTS]) {
      const september = [there(on(day, "2026-09-03"), { wholeSchool: true, classLevelIds: [] }), there(on(day, "2026-09-03"), { endsOn: "2026-09-04", wholeSchool: false, classLevelIds: [IV.id, VIII.id] })];
      const out = calendarToAdd([told(planner([{ ...on(day, "2026-08-15"), wholeSchool: true, classes: [] }]))], mine(september));
      expect(lines(out)).toEqual([`${day.name} 2026-08-15 whole school`]);
      expect(out.notes).toEqual([CALENDAR_WORDS.againOn(day.name, ["15 August 2026", "3 September 2026", "3 September to 4 September 2026"])]);
    }
  });

  it("takes a PTM two weeks later for the same one moved, and one a day after that for another PTM", () => {
    for (const [date, moved] of [["2026-10-24", true], ["2026-10-25", false], ["2026-09-26", true], ["2026-09-25", false]] as const) {
      const other = on(PTM, date);
      const planners = calendarToAdd([told(planner([other])), told(planner([PTM]))], held());
      expect(lines(planners), date).toHaveLength(moved ? 1 : 2);
      expect(lines(planners)).toContain("PTM 2026-10-10 row-4 row-8");
      expect(lines(calendarToAdd([told(planner([PTM]))], mine([there(other)]))), date).toHaveLength(moved ? 0 : 1);
    }
  });

  it("puts English and Maths on the newer date sheet's days where it swaps the two, and tells the team of both", () => {
    const paper = (name: string, date: string) => ({ ...on(EXAMS, date), name });
    const old = planner([paper("English exam", "2026-09-14"), paper("Maths exam", "2026-09-16"), paper("Science exam", "2026-09-18")]);
    const swapped = calendarToAdd([told(old), told(planner([paper("Maths exam", "2026-09-14"), paper("English exam", "2026-09-16")]))], held());
    expect(lines(swapped)).toEqual(["Science exam 2026-09-18 row-8", "Maths exam 2026-09-14 row-8", "English exam 2026-09-16 row-8"]);
    expect(swapped.notes).toEqual([
      CALENDAR_WORDS.twoDates("2026-27", "Maths exam", "14 September 2026", "16 September 2026", " for Class VIII"),
      CALENDAR_WORDS.twoDates("2026-27", "English exam", "16 September 2026", "14 September 2026", " for Class VIII"),
    ]);
    // All three changing places, and Maths moved to a day the newer sheet gives nothing else for.
    const round = calendarToAdd([told(old), told(planner([paper("Maths exam", "2026-09-14"), paper("Science exam", "2026-09-16"), paper("English exam", "2026-09-18")]))], held());
    expect(lines(round)).toEqual(["Maths exam 2026-09-14 row-8", "Science exam 2026-09-16 row-8", "English exam 2026-09-18 row-8"]);
    const only = calendarToAdd([told(old), told(planner([paper("Maths exam", "2026-09-14")]))], held());
    expect(lines(only)).toEqual(["English exam 2026-09-14 row-8", "Science exam 2026-09-18 row-8", "Maths exam 2026-09-14 row-8"]);
    expect(only.notes).toEqual([
      CALENDAR_WORDS.twoDates("2026-27", "Maths exam", "14 September 2026", "16 September 2026", " for Class VIII"),
      "The calendar has English exam and Maths exam on 14 September 2026 for Class VIII, from two year planners of 2026-27: ask the school whether English exam is on another day now.",
    ]);
  });

  it("does not bring a Sports Day the school cancelled back on an older planner's date", () => {
    const [older, newer] = [told(planner([on(SPORTS, "2026-12-12")])), told(planner([on(SPORTS, "2026-12-19")]))];
    const cancelled = calendarToAdd([older, newer], mine([], [there(on(SPORTS, "2026-12-19"))]));
    expect(cancelled.days).toEqual([]);
    expect(cancelled.notes).toEqual([
      "An older year planner of 2026-27 says 12 December 2026 for Sports Day, and the newest reading says 19 December 2026: neither was added, for the reason given for the newest.",
      CALENDAR_WORDS.changed(["Sports Day (19 December 2026)"]),
    ]);
    // Three planners, each with another date: the newest one's goes in, the team hears of both others, and cancelled none does.
    const three = [told(planner([on(SPORTS, "2026-12-05")])), older, newer];
    expect(calendarToAdd(three, held()).notes).toEqual(["12 December 2026", "5 December 2026"].map((other) => CALENDAR_WORDS.twoDates("2026-27", "Sports Day", "19 December 2026", other)));
    expect(lines(calendarToAdd(three, held()))).toEqual(["Sports Day 2026-12-19 whole school"]);
    expect(calendarToAdd(three, mine([], [there(on(SPORTS, "2026-12-19"))])).days).toEqual([]);
    // Cancelled for Class IV only.
    const forIV = calendarToAdd([older, newer], mine([], [there(on(SPORTS, "2026-12-19"), { wholeSchool: false, classLevelIds: [IV.id] })]));
    expect(lines(forIV)).toEqual(["Sports Day 2026-12-19 row-8"]);
    expect(forIV.notes).toEqual([
      CALENDAR_WORDS.twoDates("2026-27", "Sports Day", "19 December 2026", "12 December 2026", " for Class VIII"),
      CALENDAR_WORDS.olderDate("2026-27", "Sports Day", "19 December 2026", "12 December 2026", " for Class IV"),
      CALENDAR_WORDS.changed(["Sports Day (19 December 2026) for Class IV"]),
      CALENDAR_WORDS.onlyFor(["Sports Day (19 December 2026) for Class VIII"]),
    ]);
    // Cancelled on the older date, and the newer planner gives another: that one goes in, and the team hears of both.
    const again = calendarToAdd([older, newer], mine([], [there(on(SPORTS, "2026-12-12"))]));
    expect(lines(again)).toEqual(["Sports Day 2026-12-19 whole school"]);
    expect(again.notes).toEqual([CALENDAR_WORDS.twoDates("2026-27", "Sports Day", "19 December 2026", "12 December 2026"), CALENDAR_WORDS.changed(["Sports Day (12 December 2026)"])]);
  });

  it("tells the team of an older planner's PTM that stays beside the newest one's, where two older ones are both within two weeks of it", () => {
    const out = calendarToAdd(["2026-10-01", "2026-10-20", "2026-10-10"].map((date) => told(planner([on(PTM, date)]))), held());
    expect(lines(out)).toEqual(["PTM 2026-10-20 row-4 row-8", "PTM 2026-10-10 row-4 row-8"]);
    expect(out.notes).toEqual([
      CALENDAR_WORDS.twoDates("2026-27", "PTM", "10 October 2026", "1 October 2026", " for Class IV and Class VIII"),
      CALENDAR_WORDS.againOn("PTM", ["10 October 2026", "20 October 2026"]),
    ]);
  });

  it("puts Maths in on the day another planner gives English, where a planner between the two had Maths already", () => {
    const paper = (name: string, date: string) => ({ ...on(EXAMS, date), name });
    const older = [told(planner([paper("English exam", "2026-09-14")])), told(planner([paper("Maths exam", "2026-09-16")]))];
    const out = calendarToAdd([...older, told(planner([paper("Maths exam", "2026-09-14")]))], held());
    expect(lines(out)).toEqual(["English exam 2026-09-14 row-8", "Maths exam 2026-09-14 row-8"]);
    expect(out.notes).toContain(CALENDAR_WORDS.sameDay("2026-27", "Maths exam", "English exam", "14 September 2026", " for Class VIII"));
    // The newest sheet has Maths in two papers, and the second is on English's day.
    expect(lines(calendarToAdd([...older, told(planner([paper("Maths exam", "2026-09-15"), paper("Maths exam", "2026-09-14")]))], held()))).toHaveLength(3);
    // Without that planner Maths may be English under a new name, so it waits; and an English exam that is not in the calendar itself holds nothing back.
    const maths = told(planner([paper("Maths exam", "2026-09-14")]));
    expect(lines(calendarToAdd([older[0]!, maths], held()))).toEqual(["English exam 2026-09-14 row-8"]);
    const moved = calendarToAdd([older[0]!, maths], mine([there(paper("English exam", "2026-09-11"))]));
    expect(lines(moved)).toEqual(["Maths exam 2026-09-14 row-8"]);
    expect(moved.notes).toEqual([CALENDAR_WORDS.moved("English exam", "11 September 2026", "14 September 2026", " for Class VIII")]);
  });

  it("gives each Class the date of the newest planner that names it, where the third planner takes one Class back to the first one's date", () => {
    const back = [on(PTM, "2026-10-10"), on(PTM, "2026-10-17"), { ...PTM, classes: ["class-4"] }].map((d) => told(planner([d])));
    const out = calendarToAdd(back, held());
    expect(lines(out)).toEqual(["PTM 2026-10-17 row-8", "PTM 2026-10-10 row-4"]);
    expect(out.notes).toEqual([
      CALENDAR_WORDS.twoDates("2026-27", "PTM", "17 October 2026", "10 October 2026", " for Class VIII"),
      CALENDAR_WORDS.twoDates("2026-27", "PTM", "10 October 2026", "17 October 2026", " for Class IV"),
    ]);
  });

  it("leaves nothing of the whole school's Founder's Day on 14 November where a newer planner gives each Class its own date", () => {
    const founders = day({ name: "Founder's Day", startsOn: "2026-11-14" });
    const each = [on({ ...founders, wholeSchool: false, classes: ["class-4"] }, "2026-11-20"), on({ ...founders, wholeSchool: false, classes: ["class-8"] }, "2026-11-21")];
    const own = ["Founder's Day 2026-11-20 row-4", "Founder's Day 2026-11-21 row-8"];
    const both = [
      CALENDAR_WORDS.twoDates("2026-27", "Founder's Day", "20 November 2026", "14 November 2026", " for Class IV"),
      CALENDAR_WORDS.twoDates("2026-27", "Founder's Day", "21 November 2026", "14 November 2026", " for Class VIII"),
    ];
    const out = calendarToAdd([told(planner([founders])), told(planner(each))], held());
    expect(lines(out)).toEqual(own);
    expect(out.notes).toEqual(both);
    // The date is another holiday's now.
    const children = day({ name: "Children's Day", startsOn: "2026-11-14" });
    const taken = calendarToAdd([told(planner([founders])), told(planner([...each, children]))], held());
    expect(lines(taken)).toEqual([...own, "Children's Day 2026-11-14 whole school"]);
    expect(taken.notes).toEqual(both);
    // Class IV stays on the old date, with the other holiday beside it.
    const stays = [{ ...founders, wholeSchool: false, classes: ["class-4"] }, each[1]!, children];
    const beside = calendarToAdd([told(planner([founders])), told(planner(stays))], held());
    expect(lines(beside)).toEqual(["Founder's Day 2026-11-14 row-4", own[1], "Children's Day 2026-11-14 whole school"]);
    expect(beside.notes).toEqual([both[1], CALENDAR_WORDS.twoHolidays("Children's Day (14 November 2026)", "Founder's Day (14 November 2026)")]);
    // The school has that other holiday already: still nothing is said to be held back.
    const has = calendarToAdd([told(planner([founders])), told(planner(stays))], mine([there(children)]));
    expect(lines(has)).toEqual(["Founder's Day 2026-11-14 row-4", own[1]]);
    expect(has.notes).toEqual([CALENDAR_WORDS.already(1), CALENDAR_WORDS.twoHolidays("Founder's Day (14 November 2026)", "Children's Day (14 November 2026)"), both[1]]);
    // An event of the older planner that the newer one gives Class IV beside another of its own: Class VIII's waits, and Class IV has both without a question.
    const fair = calendarToAdd([told(planner([ANNUAL])), told(planner([{ ...ANNUAL, wholeSchool: false, classes: ["class-4"] }, { ...ANNUAL, name: "Science fair" }]))], held());
    expect(lines(fair)).toEqual(["Annual Day 2026-12-12 whole school", "Science fair 2026-12-12 row-4"]);
    expect(fair.notes).toEqual([CALENDAR_WORDS.otherName("Annual Day", "Science fair", "12 December 2026", " for Class VIII"), CALENDAR_WORDS.onlyFor(["Science fair (12 December 2026) for Class IV"])]);
    // Sports Day moved the same way, by a planner for each Class, and Annual Day on its old date.
    const forClass = (id: string, date: string) => ({ ...on(SPORTS, date), wholeSchool: false, classes: [id] });
    const sports = [planner([on(SPORTS, "2026-12-12")]), planner([forClass("class-4", "2026-12-18")]), planner([forClass("class-8", "2026-12-19"), ANNUAL])];
    const annual = calendarToAdd(sports.map((p) => told(p)), held());
    expect(lines(annual)).toEqual(["Sports Day 2026-12-18 row-4", "Sports Day 2026-12-19 row-8", "Annual Day 2026-12-12 whole school"]);
    expect(annual.notes.join(" ")).not.toContain("already has");
    // A school with no Classes in Rahat yet still gets its own days, and so does one whose newest planner has each Class on the old date again.
    expect(lines(calendarToAdd([told(planner([founders])), told(planner([ANNUAL]))], held({ classes: [] })))).toEqual(["Founder's Day 2026-11-14 whole school", "Annual Day 2026-12-12 whole school"]);
    const again = { ...founders, wholeSchool: false, classes: ["class-4", "class-8"] };
    expect(lines(calendarToAdd([told(planner([founders])), told(planner([each[1]!])), told(planner([again]))], held()))).toContain("Founder's Day 2026-11-14 whole school");
  });

  it("leaves no older planner's date in where the newest one's day stays out for a day of the school's own", () => {
    // The school has Sports Day on 26 December. The older planner's 5 December is three weeks before that, and a week before the newest's.
    const out = calendarToAdd([told(planner([on(SPORTS, "2026-12-05")])), told(planner([on(SPORTS, "2026-12-12")]))], mine([there(on(SPORTS, "2026-12-26"))]));
    expect(out.days).toEqual([]);
    expect(out.notes).toEqual([CALENDAR_WORDS.moved("Sports Day", "26 December 2026", "12 December 2026"), CALENDAR_WORDS.olderDate("2026-27", "Sports Day", "12 December 2026", "5 December 2026")]);
    // The school's own day is the older planner's: there is one thing to say, not two.
    const kept = calendarToAdd([told(planner([on(SPORTS, "2026-12-05")])), told(planner([on(SPORTS, "2026-12-12")]))], mine([there(on(SPORTS, "2026-12-05"))]));
    expect(kept).toEqual({ saturdays: null, days: [], notes: [CALENDAR_WORDS.moved("Sports Day", "5 December 2026", "12 December 2026")] });
  });

  it("puts the Diwali break in for the whole school where the admin has it for one Class or for each, so the school counts as closed", () => {
    const forIV = there(DIWALI, { wholeSchool: false, classLevelIds: [IV.id] });
    const out = calendarToAdd([told(planner([DIWALI]))], mine([forIV]));
    expect(lines(out)).toEqual(["Diwali break 2026-11-06 whole school"]);
    expect(out.notes).toEqual([
      "Diwali break (6 November to 10 November 2026) is in the calendar for the whole school, since Rahat counts the school as closed only then. Diwali break (6 November to 10 November 2026) for Class IV stays beside it: if the two are one, the admin takes that one off on the Calendar page.",
    ]);
    const each = calendarToAdd([told(planner([DIWALI]))], mine([forIV, { ...forIV, name: "Deepavali", classLevelIds: [VIII.id] }]));
    expect(lines(each)).toEqual(["Diwali break 2026-11-06 whole school"]);
    // Class IV's own holiday is a day longer at each end, and Class VIII's is in two parts.
    const longer = there(DIWALI, { wholeSchool: false, classLevelIds: [IV.id], startsOn: "2026-11-05", endsOn: "2026-11-11" });
    const parts = [["2026-11-06", "2026-11-07"], ["2026-11-08", "2026-11-10"]].map(([startsOn, endsOn]) => there(DIWALI, { wholeSchool: false, classLevelIds: [VIII.id], startsOn, endsOn }));
    const wider = calendarToAdd([told(planner([DIWALI]))], mine([longer, ...parts]));
    expect(lines(wider)).toEqual(["Diwali break 2026-11-06 whole school"]);
    expect(wider.notes).toEqual([
      CALENDAR_WORDS.wholeToo("Diwali break (6 November to 10 November 2026)", "closed", [
        "Diwali break (5 November to 11 November 2026) for Class IV",
        "Diwali break (6 November to 7 November 2026) for Class VIII",
        "Diwali break (8 November to 10 November 2026) for Class VIII",
      ]),
    ]);
    // Class IV's was taken off by the school, which gave it a holiday of another name: what the school took off stays off.
    const own = calendarToAdd([told(planner([DIWALI]))], mine([{ ...forIV, name: "Autumn break" }], [forIV]));
    expect(lines(own)).toEqual(["Diwali break 2026-11-06 row-8"]);
    expect(own.notes).toContain(CALENDAR_WORDS.notWhole("Diwali break (6 November to 10 November 2026)", "closed"));
    // A working Saturday is the school's to open in the same way.
    const working = day({ kind: "open", name: "Working Saturday", startsOn: "2026-11-14" });
    expect(lines(calendarToAdd([told(planner([working]))], mine([there(working, { wholeSchool: false, classLevelIds: [IV.id] })])))).toEqual(["Working Saturday 2026-11-14 whole school"]);
  });

  it("tells the team that the school counts as open in a vacation where one Class has other dates", () => {
    const summer = day({ name: "Summer vacation", startsOn: "2026-05-15", endsOn: "2026-06-30" });
    const forVIII = { ...summer, startsOn: "2026-05-25", endsOn: "2026-06-20", wholeSchool: false, classes: ["class-8"] };
    const note = "Summer vacation (15 May to 30 June 2026) is a day for the whole school on the year planner, and the calendar does not have it for every Class. Rahat counts the school itself as open on those dates, for staff leave too, until the admin settles it on the Calendar page.";
    const sheet = calendarToAdd([told(planner([summer])), told(planner([forVIII]))], held());
    expect(lines(sheet)).toEqual(["Summer vacation 2026-05-15 row-4", "Summer vacation 2026-05-25 row-8"]);
    expect(sheet.notes).toContain(note);
    const own = calendarToAdd([told(planner([summer]))], mine([there(forVIII)]));
    expect(lines(own)).toEqual(["Summer vacation 2026-05-15 row-4"]);
    expect(own.notes).toContain(note);
    // Every Class has other dates: nothing goes in, and the team still hears that the school counts as open.
    const all = calendarToAdd([told(planner([summer]))], mine([there(forVIII, { classLevelIds: [IV.id, VIII.id] })]));
    expect(all.days).toEqual([]);
    expect(all.notes).toContain(note);
    // Where the whole school is closed on those dates by a holiday of its own, there is nothing to settle.
    const closed = { ...there(summer), name: "Heat holidays", startsOn: "2026-05-10", endsOn: "2026-07-05" };
    const shut = calendarToAdd([told(planner([summer]))], mine([there(forVIII), closed]));
    expect(lines(shut)).toEqual(["Summer vacation 2026-05-15 row-4"]);
    expect(shut.notes.join(" ")).not.toContain("counts the school");
    // An exam week never closes the school.
    const exams = { ...EXAMS, wholeSchool: true, classes: [] };
    expect(calendarToAdd([told(planner([exams]))], mine([there(on(exams, "2026-09-16"), { wholeSchool: false, classLevelIds: [IV.id] })])).notes.join(" ")).not.toContain("counts the school");
  });
});
