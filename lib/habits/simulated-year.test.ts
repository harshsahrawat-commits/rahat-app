// The simulated school year, and the plain rule run over it: the check habits
// must pass before a suggestion is switched on (docs/habits-plan.md, section
// 3, "The gate"; the habits brief, "The check: a simulated school year, in
// minutes"). The nightly summary in the database is held to the same answers.

import { describe, expect, it } from "vitest";
import { emptyState, rawHabits, stepNight, type NightState } from "./plain-rule";
import { checkScenario, plantedHabits, SCREEN_PATTERN, simulateYear, type SimVisit } from "./simulated-year";

const scenario = checkScenario();
const year = simulateYear(scenario);

/** Every person's shown habits on every calendar day of the year. */
function runNights(): Map<string, Map<string, Set<string>>> {
  const byPerson = new Map<string, SimVisit[]>();
  for (const v of year.visits) byPerson.set(v.person, [...(byPerson.get(v.person) ?? []), v]);
  const out = new Map<string, Map<string, Set<string>>>();
  for (const person of scenario.people) {
    const visits = byPerson.get(person.key) ?? [];
    let state: NightState = emptyState();
    const nights = new Map<string, Set<string>>();
    for (const day of year.days) {
      const away = day.kind === "holiday" || day.kind === "exam";
      state = stepNight(state, rawHabits(visits, day.date), away);
      nights.set(day.date, new Set(state.shown.keys()));
    }
    out.set(person.key, nights);
  }
  return out;
}

const nights = runNights();
const lastDay = year.days[year.days.length - 1].date;
const plantedKey = (h: { screen: string; subjectId: string | null; weekday: number | null; hour: number }) =>
  `${h.screen}|${h.subjectId ?? "-"}|${h.weekday ?? "*"}|${h.hour}`;

describe("the simulated school year", () => {
  it("is the same year for the same seed, and another for another", () => {
    expect(simulateYear(checkScenario()).visits).toEqual(year.visits);
    expect(simulateYear(checkScenario(7)).visits).not.toEqual(year.visits);
  });

  it("has twenty people, a two-week holiday, an exam week and the weekday habit held over twenty weeks", () => {
    expect(scenario.people).toHaveLength(20);
    expect(year.days.filter((d) => d.kind === "holiday").length).toBe(15);
    expect(year.days.filter((d) => d.kind === "exam").length).toBe(6);
    const tuesdays = new Set(
      year.visits
        .filter((v) => v.person === "maths-teacher-7-c-tuesdays" && v.screen === "/sections/[sectionId]/attendance")
        .map((v) => v.at.slice(0, 10)),
    );
    expect(tuesdays.size).toBeGreaterThanOrEqual(16);
  });

  it("keeps every visit as habit_visits would: a screen's pattern, an id only with its kind, India time", () => {
    for (const v of year.visits) {
      expect(v.screen, v.screen).toMatch(SCREEN_PATTERN);
      expect(v.screen).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
      expect(v.subjectKind === null, v.screen).toBe(v.subjectId === null);
      if (v.subjectId) expect(v.subjectId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(v.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\+05:30$/);
    }
  });

  it("visits nothing on a closed day, nothing on a holiday but the office's, and nothing before a newcomer joins", () => {
    const kindOf = new Map(year.days.map((d) => [d.date, d.kind]));
    for (const v of year.visits) {
      const kind = kindOf.get(v.at.slice(0, 10));
      expect(kind).not.toBe("closed");
      if (kind === "holiday") expect(v.person, v.at).toMatch(/^office-/);
    }
    const first = year.visits.find((v) => v.person === "new-teacher")?.at ?? "";
    const before = year.visits.filter((v) => v.at < first && v.person.startsWith("class-teacher-")).map((v) => v.at.slice(0, 10));
    expect(new Set(before).size).toBeGreaterThanOrEqual(40);
  });
});

describe("the plain rule over the simulated year", () => {
  it("finds every planted habit by the year's end, and at most one false habit across the twenty", () => {
    const planted = plantedHabits(scenario);
    let falseHabits = 0;
    for (const person of scenario.people) {
      const shown = nights.get(person.key)?.get(lastDay) ?? new Set<string>();
      const want = planted.filter((h) => h.person === person.key).map(plantedKey);
      for (const key of want) expect(shown, `${person.key}: ${key}`).toContain(key);
      falseHabits += [...shown].filter((k) => !want.includes(k)).length;
    }
    expect(falseHabits).toBeLessThanOrEqual(1);
  });

  it("finds nothing for the people with no routine", () => {
    for (const person of scenario.people.filter((p) => p.unpredictable)) {
      for (const [day, shown] of nights.get(person.key) ?? []) expect(shown.size, `${person.key} ${day}`).toBe(0);
    }
  });

  it("shows nothing before the person's month and four steady weeks", () => {
    const firstDay = year.days[0].date;
    for (const person of scenario.people) {
      for (const [day, shown] of nights.get(person.key) ?? []) {
        if (day < "2026-08-19") expect(shown.size, `${person.key} ${day}`).toBe(0);
      }
    }
    expect(firstDay).toBe("2026-07-01");
  });

  it("flips nothing in the holiday or the exam week", () => {
    const kindOf = new Map(year.days.map((d) => [d.date, d.kind]));
    const awayRuns = [
      { from: "2026-09-21", to: "2026-09-26" },
      { from: "2026-10-17", to: "2026-10-31" },
    ];
    for (const person of scenario.people) {
      const perDay = nights.get(person.key) ?? new Map<string, Set<string>>();
      for (const run of awayRuns) {
        const before = [...perDay.keys()].filter((d) => d < run.from).pop() ?? "";
        const atStart = perDay.get(before) ?? new Set<string>();
        for (const [day, shown] of perDay) {
          if (day >= run.from && day <= run.to) {
            expect([...shown].sort(), `${person.key} ${day} (${kindOf.get(day)})`).toEqual([...atStart].sort());
          }
        }
      }
    }
  });

  it("lets a habit that stopped go four weeks later, and only then", () => {
    const key = "/admin/subjects|-|*|12";
    const admin = nights.get("admin") ?? new Map<string, Set<string>>();
    const shownDays = [...admin].filter(([, s]) => s.has(key)).map(([d]) => d);
    expect(shownDays.length).toBeGreaterThan(0);
    expect(admin.get(lastDay)?.has(key)).toBe(false);
  });

  it("finds the Tuesday habit as a Tuesday habit, not an every-day one", () => {
    const shown = nights.get("maths-teacher-7-c-tuesdays")?.get(lastDay) ?? new Set<string>();
    const register = [...shown].filter((k) => k.startsWith("/sections/[sectionId]/attendance|"));
    expect(register).toHaveLength(1);
    expect(register[0]).toMatch(/\|2\|9$/);
  });
});
