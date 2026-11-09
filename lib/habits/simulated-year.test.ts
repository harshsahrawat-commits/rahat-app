// The simulated school year, and the plain rule run over it: the check habits
// must pass before a suggestion is switched on (docs/habits.md, section
// 6, "How habits are checked"; the habits brief, "The check: a simulated school year, in
// minutes"). The nightly summary in the database is held to the same answers.

import { describe, expect, it } from "vitest";
import { guessPasses, tally, type GuessScore } from "./pass-marks";
import { emptyState, orderNight, prefillNight, rawHabits, stepNight, type FoundHabit, type NightState } from "./plain-rule";
import { checkScenario, madeUpId, plantedHabits, SCREEN_PATTERN, simulateYear, type SimVisit } from "./simulated-year";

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

/** Every person's silent scores of the pre-fill and the tie-break at the year's end. */
function runScores(): Map<string, { prefill: GuessScore; order: GuessScore }> {
  const out = new Map<string, { prefill: GuessScore; order: GuessScore }>();
  for (const person of scenario.people) {
    const visits = year.visits.filter((v) => v.person === person.key);
    let found: FoundHabit[] = [];
    let prefill: GuessScore | undefined;
    let order: GuessScore | undefined;
    for (const day of year.days) {
      if (day.kind === "holiday" || day.kind === "exam") continue;
      const p = prefillNight(found, visits, day.date);
      prefill = tally(prefill, day.date, p ? 1 : 0, p?.right ?? 0, p?.recency ?? 0);
      const o = orderNight(found, visits, day.date);
      order = tally(order, day.date, o.occasions, o.right, o.recency);
      found = rawHabits(visits, day.date);
    }
    out.set(person.key, { prefill: prefill!, order: order! });
  }
  return out;
}

const nights = runNights();
const scores = runScores();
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
        .filter((v) => v.person === "cover-teacher" && v.subjectId === madeUpId("section:7-C"))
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

  it("finds the Tuesday and Thursday habits as weekday habits, not every-day ones", () => {
    const shown = nights.get("cover-teacher")?.get(lastDay) ?? new Set<string>();
    const register = [...shown].filter((k) => k.startsWith("/sections/[sectionId]/attendance|")).sort();
    expect(register).toEqual(
      [`/sections/[sectionId]/attendance|${madeUpId("section:6-B")}|4|11`, `/sections/[sectionId]/attendance|${madeUpId("section:7-C")}|2|9`].sort(),
    );
  });
});

describe("the pre-fill and the tie-break over the simulated year (decision 8)", () => {
  const teachers = scenario.people.filter((p) => p.key.startsWith("class-teacher-")).map((p) => p.key);

  it("orders by habit for every Class teacher: right on 80% of at least 20 occasions in three weeks, better than plain recency", () => {
    for (const key of teachers) {
      const order = scores.get(key)!.order;
      expect(guessPasses(order), `${key}: ${JSON.stringify(order)}`).toBe(true);
    }
  });

  it("pre-fills by habit for the teacher whose cover depends on the day, and for nobody else", () => {
    const cover = scores.get("cover-teacher")!.prefill;
    expect(guessPasses(cover), JSON.stringify(cover)).toBe(true);
    for (const person of scenario.people.filter((p) => p.key !== "cover-teacher")) {
      expect(guessPasses(scores.get(person.key)!.prefill), person.key).toBe(false);
    }
  });

  it("passes neither for the people with no routine", () => {
    for (const person of scenario.people.filter((p) => p.unpredictable)) {
      const s = scores.get(person.key)!;
      expect(guessPasses(s.prefill) || guessPasses(s.order), `${person.key}: ${JSON.stringify(s)}`).toBe(false);
    }
  });
});

describe("the pass mark (decision 8)", () => {
  const score = (occasions: number, right: number, recency = 0, last = "2026-07-20") => ({ occasions, right, recency, first: "2026-07-01", last });

  it("asks 80% of at least 20 occasions over two weeks, and more right than plain recency", () => {
    expect(guessPasses(score(20, 16))).toBe(true);
    expect(guessPasses(score(20, 15))).toBe(false);
    expect(guessPasses(score(19, 19))).toBe(false);
    expect(guessPasses(score(30, 30, 0, "2026-07-14"))).toBe(false);
    expect(guessPasses(score(20, 16, 16))).toBe(false);
    expect(guessPasses({ occasions: 20, right: 20, recency: 0 })).toBe(false);
  });

  it("rises to 90% once the person has put the guess back twice", () => {
    expect(guessPasses(score(20, 17), true)).toBe(false);
    expect(guessPasses(score(20, 18), true)).toBe(true);
  });
});

describe("the pre-fill's guess, day by day", () => {
  const REGISTER = "/sections/[sectionId]/attendance";
  const sevenC = madeUpId("section:7-C");
  const sixB = madeUpId("section:6-B");
  const eightB = madeUpId("section:8-B");
  const habit = (subjectId: string, weekday: number | null, hour: number): FoundHabit => ({
    key: `${REGISTER}|${subjectId}|${weekday ?? "*"}|${hour}`,
    screen: REGISTER,
    subjectId,
    weekday,
    hour,
    days: 4,
    of: 4,
  });
  const visit = (subjectId: string, at: string): SimVisit => ({
    person: "p",
    screen: REGISTER,
    subjectKind: "section",
    subjectId,
    fromScreen: "/",
    at,
  });

  it("does not beat the last choice for someone who covers the same Section every week", () => {
    // Tuesday 3 November 2026, 7-C again, as every Tuesday.
    const found = [habit(sevenC, 2, 9)];
    const visits = [visit(sevenC, "2026-10-27T09:05:00+05:30"), visit(sevenC, "2026-11-03T09:04:00+05:30")];
    expect(prefillNight(found, visits, "2026-11-03")).toEqual({ right: 1, recency: 1 });
  });

  it("beats it for someone whose Section depends on the day", () => {
    const found = [habit(sevenC, 2, 9), habit(sixB, 4, 11)];
    const visits = [visit(sevenC, "2026-10-27T09:05:00+05:30"), visit(sixB, "2026-10-29T11:02:00+05:30"), visit(sevenC, "2026-11-03T09:04:00+05:30")];
    expect(prefillNight(found, visits, "2026-11-03")).toEqual({ right: 1, recency: 0 });
  });

  it("leaves out the person's own Class, and a day with no guess or no other register", () => {
    const found = [habit(eightB, null, 8), habit(sevenC, 2, 9)];
    // Only her own register on Tuesday: no occasion.
    expect(prefillNight(found, [visit(eightB, "2026-11-03T08:05:00+05:30")], "2026-11-03")).toBeNull();
    // A Wednesday has no weekday habit: no guess, no occasion.
    expect(prefillNight(found, [visit(sixB, "2026-11-04T10:00:00+05:30")], "2026-11-04")).toBeNull();
  });
});
