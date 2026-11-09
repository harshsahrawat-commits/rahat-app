// A made-up school year of screen visits, for habits' check and its demo.
//
// Habits is checked on a simulated school year that runs in minutes, not on a
// month of real teachers (Harsh, 31 October 2026, Q4 of the habits brief;
// docs/habits.md, section 6, "How habits are checked"). This file makes that
// year: twenty made-up members of staff, some with planted steady habits, one
// with a weekday habit held over twenty weeks, some with no routine at all, a
// two-week holiday, an exam week and noise. It answers the visits (as
// habit_visits would hold them) and the truth: which habits were planted, so a
// test can say whether the nightly summary found them and invented none.
//
// The same scenario, given NextGen's real people and records instead of the
// made-up ids, is the ready-made month the demo shows (habits pull request 7).
//
// Nothing here reads the clock or a random source of its own: the same seed
// gives the same year, so a failing check fails the same way every time.

/** What a screen is about, as habit_visits keeps it. */
export type SubjectKind = "section" | "child" | "application" | "staff" | "class" | "group" | "test" | "notice";

/** The kind of account, as staff.role holds it. */
export type AccountKind = "admin" | "principal" | "teacher" | "office" | "counselor" | "custom";

/** One routine: a screen the person opens at about the same time. */
export type Routine = {
  screen: string;
  subjectKind?: SubjectKind;
  subjectId?: string;
  /** The hour in India (0 to 23) and the minute it usually starts. */
  hour: number;
  minute?: number;
  /** 1 Monday to 7 Sunday; empty for every school day. */
  weekday?: number;
  /** How likely the person opens it on a day it applies (0 to 1). */
  chance: number;
  /** The screen they usually come from; the home page when empty. */
  from?: string;
  /** Kept in an exam week too (a register is); dropped when false. */
  inExamWeeks?: boolean;
  /** Only from this school day (counted from 0) and before this one. */
  fromDay?: number;
  untilDay?: number;
};

export type SimPerson = {
  key: string;
  kind: AccountKind;
  routines: Routine[];
  /** How many stray visits a day, on average, at any hour of the working day. */
  noise: number;
  /** No routine at all: every visit is a stray one. */
  unpredictable?: boolean;
  /** Opens Rahat on holidays too (the office in admission season). */
  worksHolidays?: boolean;
  /** How likely the person opens Rahat on a school day (0 to 1). */
  presence?: number;
  /** Joins on this school day (counted from 0): no visit before it. */
  joinsOnDay?: number;
};

export type Scenario = {
  seed: number;
  /** The first school day, YYYY-MM-DD. */
  start: string;
  /** How many school days to simulate. */
  schoolDays: number;
  /** The weekdays the school is open (1 Monday to 7 Sunday). */
  openWeekdays: number[];
  /** Closed ranges, both ends included, YYYY-MM-DD. */
  holidays: { from: string; to: string }[];
  examWeeks: { from: string; to: string }[];
  people: SimPerson[];
  /** Screens a stray visit may land on. */
  strayScreens: string[];
};

export type SimVisit = {
  person: string;
  screen: string;
  subjectKind: SubjectKind | null;
  subjectId: string | null;
  fromScreen: string | null;
  /** India time, as an ISO timestamp with its +05:30 offset. */
  at: string;
};

/** A planted habit: what the nightly summary must find. */
export type PlantedHabit = {
  person: string;
  screen: string;
  subjectId: string | null;
  weekday: number | null;
  hour: number;
};

export type SimYear = {
  visits: SimVisit[];
  planted: PlantedHabit[];
  /** Every calendar day of the simulation and what it was. */
  days: { date: string; kind: "school" | "holiday" | "exam" | "closed" }[];
};

/** The address-pattern rule habit_visits enforces (migration 20261101090000). */
export const SCREEN_PATTERN = /^(\/|(\/([a-z][a-z0-9-]*|\[[a-zA-Z]+\]))+)$/;

/** A routine at or above this chance is planted as a habit to be found. */
export const PLANTED_CHANCE = 0.8;

/** A small seeded random source (mulberry32): the same seed, the same year. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** YYYY-MM-DD plus n days. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 1 Monday to 7 Sunday. */
export function isoWeekday(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

const within = (date: string, ranges: { from: string; to: string }[]) =>
  ranges.some((r) => date >= r.from && date <= r.to);

const pad = (n: number) => String(n).padStart(2, "0");

/** India time on a day, as an ISO timestamp with its offset. */
export function indiaTime(date: string, hour: number, minute: number): string {
  return `${date}T${pad(hour)}:${pad(minute)}:00+05:30`;
}

/** Simulate the year: every visit, in time order, and the planted truth. */
export function simulateYear(scenario: Scenario): SimYear {
  const random = seeded(scenario.seed);
  const pick = <T>(xs: T[]): T => xs[Math.floor(random() * xs.length)];
  const visits: SimVisit[] = [];
  const days: SimYear["days"] = [];

  let schoolDay = 0;
  for (let date = scenario.start; schoolDay < scenario.schoolDays; date = addDays(date, 1)) {
    const weekday = isoWeekday(date);
    const open = scenario.openWeekdays.includes(weekday);
    const holiday = within(date, scenario.holidays);
    const exam = within(date, scenario.examWeeks);
    // A Sunday inside the break is part of the break: an away day, as the
    // school calendar counts it.
    const kind = holiday ? "holiday" : !open ? "closed" : exam ? "exam" : "school";
    days.push({ date, kind });
    if (!open) continue;

    for (const person of scenario.people) {
      if (holiday && !person.worksHolidays) continue;
      if (person.joinsOnDay !== undefined && schoolDay < person.joinsOnDay) continue;
      if (random() > (person.presence ?? 0.95)) continue;
      const today: SimVisit[] = [];
      // Every day the person opens Rahat starts on the home page.
      today.push(visit(person.key, "/", null, null, null, date, 7, 30 + Math.floor(random() * 30)));

      if (!person.unpredictable && !holiday) {
        for (const r of person.routines) {
          if (r.weekday && r.weekday !== weekday) continue;
          if (exam && r.inExamWeeks === false) continue;
          if (r.fromDay !== undefined && schoolDay < r.fromDay) continue;
          if (r.untilDay !== undefined && schoolDay >= r.untilDay) continue;
          if (random() >= r.chance) continue;
          // Within twenty minutes of the usual time, never into the next hour.
          const minute = Math.min(59, (r.minute ?? 5) + Math.floor(random() * 20));
          today.push(visit(person.key, r.screen, r.subjectKind ?? null, r.subjectId ?? null, r.from ?? "/", date, r.hour, minute));
        }
      }
      const strays = person.unpredictable ? 3 + Math.floor(random() * 4) : poisson(random, person.noise);
      for (let i = 0; i < strays; i += 1) {
        today.push(visit(person.key, pick(scenario.strayScreens), null, null, "/", date, 8 + Math.floor(random() * 9), Math.floor(random() * 60)));
      }
      today.sort((a, b) => a.at.localeCompare(b.at));
      visits.push(...today);
    }
    if (!holiday) schoolDay += 1;
  }

  visits.sort((a, b) => a.at.localeCompare(b.at) || a.person.localeCompare(b.person));
  return { visits, planted: plantedHabits(scenario), days };
}

function visit(
  person: string,
  screen: string,
  subjectKind: SubjectKind | null,
  subjectId: string | null,
  fromScreen: string | null,
  date: string,
  hour: number,
  minute: number,
): SimVisit {
  return { person, screen, subjectKind, subjectId, fromScreen, at: indiaTime(date, hour, minute) };
}

/** A small count with the given mean (Knuth's method; the means here are small). */
function poisson(random: () => number, mean: number): number {
  if (mean <= 0) return 0;
  const limit = Math.exp(-mean);
  let k = 0;
  let p = random();
  while (p > limit) {
    k += 1;
    p *= random();
  }
  return k;
}

/** The habits planted in a scenario: steady routines at or above PLANTED_CHANCE, held to its end. */
export function plantedHabits(scenario: Scenario): PlantedHabit[] {
  return scenario.people
    .filter((p) => !p.unpredictable)
    .flatMap((p) =>
      p.routines
        .filter((r) => r.chance >= PLANTED_CHANCE && r.untilDay === undefined)
        .map((r) => ({
          person: p.key,
          screen: r.screen,
          subjectId: r.subjectId ?? null,
          weekday: r.weekday ?? null,
          hour: r.hour,
        })),
    );
}

/** A made-up id for a scenario's records, stable for a name ("section:8-B"). */
export function madeUpId(name: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (const ch of name) {
    h1 = Math.imul(h1 ^ ch.charCodeAt(0), 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch.charCodeAt(0), 0x5bd1e995) >>> 0;
  }
  const hex = (h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")).repeat(2);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const REGISTER = "/sections/[sectionId]/attendance";

/**
 * The check's school year: twenty made-up staff from 1 July 2026, Monday to
 * Saturday, 120 school days, the autumn break (two weeks) and an exam week.
 * Built on 20 October 2026's description of the gate and Harsh's Q4.
 */
export function checkScenario(seed = 20261031): Scenario {
  const sec = (name: string) => madeUpId(`section:${name}`);
  const classTeachers = ["6-A", "6-B", "7-A", "7-B", "8-A", "8-B", "9-A", "9-B"].map((section, i) => ({
    key: `class-teacher-${section}`,
    kind: "teacher" as const,
    noise: 1.5,
    routines: [
      // The register every morning, the plan's own example (8:10).
      { screen: REGISTER, subjectKind: "section" as const, subjectId: sec(section), hour: 8, minute: 5, chance: 0.95, inExamWeeks: true },
      // Their Section's results after lunch, most days: a page deeper than
      // the side menu's own, so the one Rahat suggests (Harsh's choice (a),
      // 1 November 2026: never a page the menu already holds).
      { screen: "/marks/sections/[sectionId]", subjectKind: "section" as const, subjectId: sec(section), hour: 13 + (i % 2), minute: 10, chance: 0.85, inExamWeeks: false },
      // An occasional look at Remarks: not steady enough to be a habit.
      { screen: "/remarks", hour: 15, chance: 0.3 },
    ],
  }));
  return {
    seed,
    start: "2026-07-01",
    schoolDays: 120,
    openWeekdays: [1, 2, 3, 4, 5, 6],
    holidays: [{ from: "2026-10-17", to: "2026-10-31" }],
    examWeeks: [{ from: "2026-09-21", to: "2026-09-26" }],
    strayScreens: [
      "/students",
      "/students/[studentId]",
      "/marks",
      "/remarks",
      "/notices",
      "/calendar",
      "/me",
      "/your-class",
      "/marks/tests/[testId]",
    ],
    people: [
      ...classTeachers,
      {
        // The plan's weekday habit: on Tuesdays she covers 7-C's first
        // period, and on Thursdays 6-B's fourth, so the register she takes
        // depends on the day: the pre-fill by habit's own case, which her
        // last choice gets wrong.
        key: "cover-teacher",
        kind: "teacher",
        noise: 1,
        routines: [
          { screen: REGISTER, subjectKind: "section", subjectId: sec("7-C"), hour: 9, minute: 0, weekday: 2, chance: 0.9, inExamWeeks: true },
          { screen: REGISTER, subjectKind: "section", subjectId: sec("6-B"), hour: 11, minute: 0, weekday: 4, chance: 0.9, inExamWeeks: true },
          { screen: "/marks", hour: 14, minute: 0, chance: 0.85 },
        ],
      },
      ...["office-1", "office-2", "office-3"].map((key) => ({
        key,
        kind: "office" as const,
        noise: 2,
        worksHolidays: true,
        routines: [
          { screen: "/admissions", hour: 10, minute: 0, chance: 0.9 },
          { screen: "/students/admit", hour: 11, minute: 30, chance: 0.4 },
        ],
      })),
      {
        key: "principal",
        kind: "principal",
        noise: 2,
        routines: [
          { screen: "/notices", hour: 11, minute: 0, weekday: 1, chance: 0.9 },
          { screen: "/calendar", hour: 9, minute: 15, chance: 0.6 },
        ],
      },
      {
        key: "admin",
        kind: "admin",
        noise: 1,
        routines: [
          { screen: "/admin/staff", hour: 9, minute: 30, chance: 0.85 },
          // A habit that stops at the term's turn: it must go, four weeks on.
          { screen: "/admin/subjects", hour: 12, minute: 0, chance: 0.9, untilDay: 60 },
        ],
      },
      {
        key: "counselor",
        kind: "counselor",
        noise: 1,
        routines: [{ screen: "/students", hour: 12, minute: 0, chance: 0.8 }],
      },
      {
        // A new teacher who joins after the term starts: her month starts at her first visit.
        key: "new-teacher",
        kind: "teacher",
        noise: 1,
        joinsOnDay: 40,
        routines: [
          { screen: "/marks/groups/[groupId]", subjectKind: "group", subjectId: madeUpId("group:science-8"), hour: 10, minute: 0, chance: 0.9 },
        ],
      },
      ...["drifter-1", "drifter-2", "drifter-3", "drifter-4"].map((key) => ({
        key,
        kind: "teacher" as const,
        noise: 0,
        unpredictable: true,
        routines: [],
      })),
    ],
  };
}
