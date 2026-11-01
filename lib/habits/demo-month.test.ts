// The demo's months (./demo-month.ts), run through the plain rule the nightly
// summary is held to (./plain-rule.ts; the simulated school year holds the
// database to the same answers): by the day before filming, every planted
// habit shows, and the guesses the demo films have passed their marks.

import { describe, expect, it } from "vitest";
import { guessPasses, tally, type GuessScore } from "./pass-marks";
import { emptyState, orderNight, prefillNight, rawHabits, stepNight, type FoundHabit, type NightState } from "./plain-rule";
import { COVER_TEACHER, DEMO_SCHOOL_DAYS, demoScenario, demoStart, type DemoPerson } from "./demo-month";
import { isoWeekday, madeUpId, plantedHabits, SCREEN_PATTERN, simulateYear } from "./simulated-year";

const TODAY = "2026-11-02";
const sec = (name: string) => madeUpId(`section:${name}`);

/** NextGen's people as the loader reads them, with made-up ids for their records. */
const DEMO_PEOPLE: DemoPerson[] = [
  { email: "principal@nextgen.test", kind: "principal", classSection: null, group: null, cover: [] },
  { email: "vice-principal@nextgen.test", kind: "principal", classSection: null, group: null, cover: [] },
  { email: "admissions@nextgen.test", kind: "office", classSection: null, group: null, cover: [] },
  { email: "counsellor@nextgen.test", kind: "counselor", classSection: null, group: null, cover: [] },
  { email: "class-teacher.4b@nextgen.test", kind: "teacher", classSection: sec("4-B"), group: null, cover: [] },
  {
    email: COVER_TEACHER,
    kind: "teacher",
    classSection: sec("7-B"),
    group: null,
    cover: [sec("7-A"), sec("7-C"), sec("6-B"), sec("7-D"), sec("8-A")],
  },
  { email: "teacher.music@nextgen.test", kind: "teacher", classSection: null, group: madeUpId("group:music-6"), cover: [] },
  { email: "admin@nextgen.test", kind: "admin", classSection: null, group: null, cover: [] },
];

const scenario = demoScenario(DEMO_PEOPLE, TODAY, {
  closed: [{ from: "2026-10-19", to: "2026-10-23" }],
  exams: [{ from: "2026-09-21", to: "2026-09-25" }],
});
const year = simulateYear(scenario);

/** Each person's shown habits on the last night, and the guesses' scores, by the plain rule. */
function lastNight(email: string): { shown: Set<string>; prefill: GuessScore | undefined; order: GuessScore | undefined } {
  const visits = year.visits.filter((v) => v.person === email);
  let state: NightState = emptyState();
  let found: FoundHabit[] = [];
  let prefill: GuessScore | undefined;
  let order: GuessScore | undefined;
  for (const day of year.days) {
    const away = day.kind === "holiday" || day.kind === "exam";
    if (!away) {
      const p = prefillNight(found, visits, day.date);
      prefill = tally(prefill, day.date, p ? 1 : 0, p?.right ?? 0, p?.recency ?? 0);
      const o = orderNight(found, visits, day.date);
      order = tally(order, day.date, o.occasions, o.right, o.recency);
    }
    found = rawHabits(visits, day.date);
    state = stepNight(state, found, away);
  }
  return { shown: new Set(state.shown.keys()), prefill, order };
}

const key = (h: { screen: string; subjectId: string | null; weekday: number | null; hour: number }) =>
  `${h.screen}|${h.subjectId ?? "-"}|${h.weekday ?? "*"}|${h.hour}`;

describe("demoStart", () => {
  it("counts back the open weekdays before today, outside a break", () => {
    // Monday 2 November: the five weekdays before it start on Monday 26 October.
    expect(demoStart("2026-11-02", 5, { closed: [], exams: [] })).toBe("2026-10-26");
    // A closed Wednesday is not one of them.
    expect(demoStart("2026-11-02", 5, { closed: [{ from: "2026-10-28", to: "2026-10-28" }], exams: [] })).toBe("2026-10-23");
    // An exam day is a school day.
    expect(demoStart("2026-11-02", 5, { closed: [], exams: [{ from: "2026-10-28", to: "2026-10-28" }] })).toBe("2026-10-26");
  });
});

describe("the demo's months", () => {
  it("are sixty school days that end on the last school day before today", () => {
    // Monday 2 November: the last is Friday 30 October.
    expect(year.days.at(-1)!.date).toBe("2026-10-30");
    expect(year.days.filter((d) => d.kind === "school" || d.kind === "exam")).toHaveLength(DEMO_SCHOOL_DAYS);
    expect(year.visits.every((v) => v.at < `${TODAY}T00:00:00+05:30`)).toBe(true);
  });

  it("are visits habit_visits takes, on weekdays the school is open", () => {
    for (const v of year.visits) {
      expect(v.screen).toMatch(SCREEN_PATTERN);
      expect(v.subjectKind === null).toBe(v.subjectId === null);
      expect(isoWeekday(v.at.slice(0, 10))).toBeLessThanOrEqual(5);
    }
    // Nobody but the office opens Rahat in the break.
    const inBreak = year.visits.filter((v) => v.at >= "2026-10-19" && v.at < "2026-10-24");
    expect(new Set(inBreak.map((v) => v.person))).toEqual(new Set(["admissions@nextgen.test"]));
  });

  it("give every person something to show", () => {
    for (const p of DEMO_PEOPLE) {
      expect(plantedHabits(scenario).some((h) => h.person === p.email), p.email).toBe(true);
    }
  });

  it("show every planted habit on the first day of filming", () => {
    for (const p of DEMO_PEOPLE) {
      const { shown } = lastNight(p.email);
      for (const h of plantedHabits(scenario).filter((x) => x.person === p.email)) {
        expect(shown.has(key(h)), `${p.email}: ${key(h)}`).toBe(true);
      }
    }
  });

  it("switch on the class chooser by the day for the cover teacher, and the usual order for the Class teachers", () => {
    expect(guessPasses(lastNight(COVER_TEACHER).prefill)).toBe(true);
    expect(guessPasses(lastNight(COVER_TEACHER).order)).toBe(true);
    expect(guessPasses(lastNight("class-teacher.4b@nextgen.test").order)).toBe(true);
    // Nobody else takes another class's register.
    expect(guessPasses(lastNight("class-teacher.4b@nextgen.test").prefill)).toBe(false);
  });
});
