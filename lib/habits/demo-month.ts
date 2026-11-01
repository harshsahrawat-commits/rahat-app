// The ready-made months NextGen's demo shows (habits pull request 7; the
// habits brief, "What the silent month means now"): at a real school Rahat
// watches each person for a month before it changes anything, so for filming
// NextGen's sign-ins get the visits of the weeks before today, made the way
// the simulated school year makes them (./simulated-year.ts), and the nightly
// summary runs over them. On the first day of filming the people already
// have their habits, suggested Quick links, the class chooser opening on the
// day's Section and same-day work in their usual order, each saying why with
// "Put it back".
//
// Long enough for all of that by the rules of migration
// 20261101120000_habits_nightly.sql: a month (20 days with a visit) before
// anything is found, four weeks before a habit shows, and a guess's 20
// occasions over three weeks before it switches on: fifty-five school days
// at least, so sixty, Monday to Friday (open at every school, whatever its
// Saturdays), ending on the last school day before today. With a break among
// them they can start more than 90 days back; the nightly summary reads every
// night before the 90-day deletion takes the oldest visits, so nothing is
// lost.
//
// Pure: the people and their records come from NextGen's own database
// (./demo-month.live.test.ts, `npm run habits:demo`), and the same months are
// run through the real nightly summary on a throwaway database
// (./demo-month.integration.test.ts).

import { addDays, isoWeekday, type AccountKind, type Routine, type Scenario, type SimPerson } from "./simulated-year";

export const DEMO_SEED = 20261101;
export const DEMO_SCHOOL_DAYS = 60;
export const DEMO_OPEN_WEEKDAYS = [1, 2, 3, 4, 5];

const REGISTER = "/sections/[sectionId]/attendance";

/** One of NextGen's sign-ins, with the records their routines are about. */
export type DemoPerson = {
  email: string;
  kind: AccountKind;
  /** The Section they are Class teacher of today, if any. */
  classSection: string | null;
  /** A teaching group they teach today, if any. */
  group: string | null;
  /**
   * Other Sections whose register they take, one for each weekday from
   * Monday: the teacher who covers a first period most days, the pre-fill by
   * habit's own case.
   */
  cover: string[];
};

/** The person the demo shows covering other classes: Rachna Sen, Class teacher of 7-B. */
export const COVER_TEACHER = "class-teacher.7b@nextgen.test";

/** The routines of the people whose work is not a Section or a group, by their sign-in. */
const BY_EMAIL: Readonly<Record<string, Routine[]>> = {
  "principal@nextgen.test": [
    { screen: "/notices", hour: 11, minute: 0, weekday: 1, chance: 0.9 },
    { screen: "/calendar", hour: 9, minute: 15, chance: 0.85 },
  ],
  "vice-principal@nextgen.test": [
    { screen: "/marks", hour: 10, minute: 0, chance: 0.85 },
    { screen: "/remarks", hour: 14, minute: 0, weekday: 5, chance: 0.9 },
  ],
  "admissions@nextgen.test": [
    { screen: "/admissions", hour: 10, minute: 0, chance: 0.9 },
    { screen: "/students/admit", hour: 11, minute: 30, chance: 0.4 },
  ],
  "counsellor@nextgen.test": [{ screen: "/students", hour: 12, minute: 0, chance: 0.85 }],
  "admin@nextgen.test": [
    { screen: "/admin/staff", hour: 9, minute: 30, chance: 0.85 },
    { screen: "/admin/calendar", hour: 12, minute: 0, weekday: 3, chance: 0.9 },
  ],
};

/** What a person opens most days, from who they are and what they hold. */
export function demoRoutines(person: DemoPerson): Routine[] {
  const routines: Routine[] = [...(BY_EMAIL[person.email] ?? [])];
  if (person.classSection) {
    // The register every morning (the plan's own example, 8:10), and Your
    // Class after lunch.
    routines.push(
      { screen: REGISTER, subjectKind: "section", subjectId: person.classSection, hour: 8, minute: 5, chance: 0.95, inExamWeeks: true },
      { screen: "/your-class", hour: 13, minute: 10, chance: 0.85, inExamWeeks: false },
    );
  }
  person.cover.slice(0, 5).forEach((section, i) => {
    routines.push({ screen: REGISTER, subjectKind: "section", subjectId: section, hour: 9, minute: 0, weekday: i + 1, chance: 0.9, inExamWeeks: true });
  });
  if (person.group) {
    routines.push({ screen: "/marks/groups/[groupId]", subjectKind: "group", subjectId: person.group, hour: 10, minute: 0, chance: 0.9 });
  }
  return routines;
}

/** Days the whole school is away (a holiday or break, an exam), each both ends included. */
export type AwayDays = { closed: { from: string; to: string }[]; exams: { from: string; to: string }[] };

const within = (date: string, ranges: { from: string; to: string }[]) => ranges.some((r) => date >= r.from && date <= r.to);

/**
 * The first day of the demo's school days: walking back from the day before
 * `today`, the open weekdays outside a closed range, as simulateYear() counts
 * them, so its last school day is the day before today.
 */
export function demoStart(today: string, schoolDays: number, away: AwayDays, openWeekdays = DEMO_OPEN_WEEKDAYS): string {
  let date = today;
  for (let counted = 0; counted < schoolDays; ) {
    date = addDays(date, -1);
    if (openWeekdays.includes(isoWeekday(date)) && !within(date, away.closed)) counted += 1;
  }
  return date;
}

/** The demo's months, for NextGen's people, ending the day before `today`. */
export function demoScenario(people: DemoPerson[], today: string, away: AwayDays = { closed: [], exams: [] }): Scenario {
  const simPeople: SimPerson[] = people.map((p) => ({
    key: p.email,
    kind: p.kind,
    noise: 1,
    // The office works through a break, in admission season.
    worksHolidays: p.email === "admissions@nextgen.test",
    routines: demoRoutines(p),
  }));
  return {
    seed: DEMO_SEED,
    start: demoStart(today, DEMO_SCHOOL_DAYS, away),
    schoolDays: DEMO_SCHOOL_DAYS,
    openWeekdays: DEMO_OPEN_WEEKDAYS,
    holidays: away.closed,
    examWeeks: away.exams,
    // Pages every member of staff opens now and then, at any hour.
    strayScreens: ["/students", "/notices", "/calendar", "/me"],
    people: simPeople,
  };
}
