// Habits' plain rule, written once in TypeScript: the reference the nightly
// summary (habits_summarise() in migration 20261101120000_habits_nightly.sql)
// is checked against on the simulated school year, night for night
// (lib/habits/nightly.integration.test.ts).
//
// The rule is docs/habits-plan.md's, section 2, "The rules, and the nightly
// summary", as agreed with the owner on 20 October 2026:
//   - the window is the person's last 20 school days, a school day being a
//     day on which they opened Rahat (holidays and leave do not count; the
//     office working through a break keeps learning);
//   - a habit is a screen (about one record) opened on at least 60% of those
//     days in the same hour, "12 of 20 mornings", or on at least 60% of one
//     weekday's days in the window, at least three of them, "3 of 4 Tuesdays";
//   - the home page and the admin's School set-up are never habits;
//   - nothing is found before the person's month (20 such days);
//   - steadiness: a habit holds four weeks before it shows and is absent four
//     weeks before it goes; the school calendar's holidays and exam weeks are
//     away weeks that count for neither (the habits brief, "Taken without
//     asking", 31 October 2026).
// "Forget this" and the scoring of the Quick links are the nightly summary's
// alone, and are checked on the database in the same test file. The silent
// scores of the pre-fill and the tie-break are written here too
// (prefillNight, orderNight), and the database is held to them night by night.

import type { SimVisit } from "./simulated-year";

export const WINDOW_DAYS = 20;
export const HABIT_SHARE = 0.6;
export const MIN_WEEKDAY_DAYS = 3;
export const STEADY_DAYS = 28;
/** Never habits themselves: where everyone lands after signing in. */
export const LANDING_SCREENS = new Set(["/", "/admin"]);

export type FoundHabit = {
  key: string;
  screen: string;
  subjectId: string | null;
  /** 1 Monday to 7 Sunday, or null for every day. */
  weekday: number | null;
  hour: number;
  /** The days it was seen on, and the days it could have been. */
  days: number;
  of: number;
};

/** The hour and date in India of a visit's timestamp. */
export function indiaParts(at: string): { date: string; hour: number; weekday: number } {
  const ms = Date.parse(at) + 330 * 60 * 1000;
  const d = new Date(ms);
  const day = d.getUTCDay();
  return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours(), weekday: day === 0 ? 7 : day };
}

/** A habit's key: the same key forget_habit() takes. */
export function habitKey(screen: string, subjectId: string | null, weekday: number | null, hour: number): string {
  return `${screen}|${subjectId ?? "-"}|${weekday ?? "*"}|${hour}`;
}

/** The raw habits in one person's visits as of the end of a day (YYYY-MM-DD). */
export function rawHabits(visits: SimVisit[], asOf: string): FoundHabit[] {
  const parts = visits.map((v) => ({ v, ...indiaParts(v.at) })).filter((x) => x.date <= asOf);
  const window = [...new Set(parts.map((x) => x.date))].sort().slice(-WINDOW_DAYS);
  if (window.length < WINDOW_DAYS) return [];
  const inWindow = new Set(window);
  const weekdayOf = new Map(window.map((d) => [d, indiaParts(`${d}T12:00:00+05:30`).weekday]));

  // The days each screen, record and hour was seen on.
  const seen = new Map<string, { screen: string; subjectId: string | null; hour: number; days: Set<string> }>();
  for (const x of parts) {
    if (!inWindow.has(x.date) || LANDING_SCREENS.has(x.v.screen)) continue;
    const id = `${x.v.screen}|${x.v.subjectId ?? "-"}|${x.hour}`;
    const entry = seen.get(id) ?? { screen: x.v.screen, subjectId: x.v.subjectId, hour: x.hour, days: new Set<string>() };
    entry.days.add(x.date);
    seen.set(id, entry);
  }

  const found: FoundHabit[] = [];
  for (const e of seen.values()) {
    if (e.days.size >= HABIT_SHARE * window.length) {
      found.push({ key: habitKey(e.screen, e.subjectId, null, e.hour), ...pick(e), weekday: null, days: e.days.size, of: window.length });
      continue;
    }
    for (let wd = 1; wd <= 7; wd += 1) {
      const of = window.filter((d) => weekdayOf.get(d) === wd).length;
      if (of < MIN_WEEKDAY_DAYS) continue;
      const days = [...e.days].filter((d) => weekdayOf.get(d) === wd).length;
      if (days >= HABIT_SHARE * of) {
        found.push({ key: habitKey(e.screen, e.subjectId, wd, e.hour), ...pick(e), weekday: wd, days, of });
      }
    }
  }
  return found.sort((a, b) => a.key.localeCompare(b.key));
}

const pick = (e: { screen: string; subjectId: string | null; hour: number }) => ({
  screen: e.screen,
  subjectId: e.subjectId,
  hour: e.hour,
});

export type NightState = {
  /** Shown habits, by key. */
  shown: Map<string, FoundHabit>;
  /** Counted days each key has been found in a row (not yet shown). */
  heldFor: Map<string, number>;
  /** Counted days each shown key has been missing in a row. */
  missingFor: Map<string, number>;
};

export function emptyState(): NightState {
  return { shown: new Map(), heldFor: new Map(), missingFor: new Map() };
}

/**
 * One night of steadiness. On an away day (a holiday or an exam-week day in
 * the school calendar) nothing is counted and nothing changes; on any other
 * calendar day, a habit found that night counts a day held, a shown habit not
 * found counts a day missing, and either flips after STEADY_DAYS.
 */
export function stepNight(state: NightState, found: FoundHabit[], away: boolean): NightState {
  if (away) return state;
  const next: NightState = { shown: new Map(state.shown), heldFor: new Map(), missingFor: new Map() };
  const foundKeys = new Map(found.map((h) => [h.key, h]));
  for (const [key, habit] of foundKeys) {
    if (next.shown.has(key)) {
      next.shown.set(key, habit);
      continue;
    }
    const held = (state.heldFor.get(key) ?? 0) + 1;
    if (held >= STEADY_DAYS) next.shown.set(key, habit);
    else next.heldFor.set(key, held);
  }
  for (const key of state.shown.keys()) {
    if (foundKeys.has(key)) continue;
    const missing = (state.missingFor.get(key) ?? 0) + 1;
    if (missing >= STEADY_DAYS) next.shown.delete(key);
    else next.missingFor.set(key, missing);
  }
  return next;
}

/** The register: the screen the pre-fill guesses a Section for. */
export const REGISTER_SCREEN = "/sections/[sectionId]/attendance";

const keyOf = (screen: string, subjectId: string | null) => `${screen}|${subjectId ?? "-"}`;
const byTimeThenId = (a: SimVisit, b: SimVisit) => a.at.localeCompare(b.at) || (a.subjectId ?? "").localeCompare(b.subjectId ?? "");

/**
 * One day's occasion for the pre-fill by habit, as habits_guess_scores()
 * counts it, or null when there is none. `found` is what the plain rule found
 * the night before. The Sections whose register the person opens every day
 * are their own Class's, waiting for them, and out of it; the guess is the
 * Section their habit for the day's weekday leads to (most days, then the
 * earliest hour); an occasion is a day with a guess on which they opened
 * another Section's register, right when the first such was the guess, and
 * right for plain recency when it was the last such before the day.
 */
export function prefillNight(found: FoundHabit[], visits: SimVisit[], night: string): { right: number; recency: number } | null {
  const own = new Set(found.filter((h) => h.screen === REGISTER_SCREEN && h.subjectId && h.weekday === null).map((h) => h.subjectId!));
  const weekday = indiaParts(`${night}T12:00:00+05:30`).weekday;
  const guess = found
    .filter((h) => h.screen === REGISTER_SCREEN && h.subjectId && h.weekday === weekday && !own.has(h.subjectId))
    .sort((a, b) => b.days - a.days || a.hour - b.hour || a.subjectId!.localeCompare(b.subjectId!))[0]?.subjectId;
  if (!guess) return null;
  const others = visits.filter((v) => v.screen === REGISTER_SCREEN && v.subjectId && !own.has(v.subjectId));
  const today = others.filter((v) => indiaParts(v.at).date === night).sort(byTimeThenId)[0];
  if (!today) return null;
  const before = others
    .filter((v) => indiaParts(v.at).date < night)
    .sort((a, b) => b.at.localeCompare(a.at) || (a.subjectId ?? "").localeCompare(b.subjectId ?? ""))[0];
  return { right: today.subjectId === guess ? 1 : 0, recency: today.subjectId === before?.subjectId ? 1 : 0 };
}

/**
 * One day's occasions for the tie-break in "Waiting for you", as
 * habits_guess_scores() counts them. Each page the person usually opens on
 * the day's weekday, at its earliest usual hour; every two of them opened
 * that day at different usual hours are an occasion, right when the earlier
 * usual hour was opened first, and right for plain recency when the page
 * opened most recently before the day was. A tie in time is right for
 * neither; plain recency has no guess when neither page was opened before, or
 * both at the same moment.
 */
export function orderNight(found: FoundHabit[], visits: SimVisit[], night: string): { occasions: number; right: number; recency: number } {
  const weekday = indiaParts(`${night}T12:00:00+05:30`).weekday;
  const hourOf = new Map<string, number>();
  for (const h of found) {
    if (h.weekday !== null && h.weekday !== weekday) continue;
    const k = keyOf(h.screen, h.subjectId);
    hourOf.set(k, Math.min(hourOf.get(k) ?? 24, h.hour));
  }
  const today = new Map<string, string>();
  const before = new Map<string, string>();
  for (const v of visits) {
    const k = keyOf(v.screen, v.subjectId);
    if (!hourOf.has(k)) continue;
    const date = indiaParts(v.at).date;
    if (date === night) {
      if (!today.has(k) || v.at < today.get(k)!) today.set(k, v.at);
    } else if (date < night) {
      if (!before.has(k) || v.at > before.get(k)!) before.set(k, v.at);
    }
  }
  const opened = [...today.keys()];
  let occasions = 0;
  let right = 0;
  let recency = 0;
  for (let i = 0; i < opened.length; i += 1) {
    for (let j = i + 1; j < opened.length; j += 1) {
      const a = opened[i]!;
      const b = opened[j]!;
      const ha = hourOf.get(a)!;
      const hb = hourOf.get(b)!;
      if (ha === hb) continue;
      occasions += 1;
      const ta = today.get(a)!;
      const tb = today.get(b)!;
      if (ta === tb) continue;
      if (ha < hb === ta < tb) right += 1;
      const la = before.get(a) ?? "";
      const lb = before.get(b) ?? "";
      if (la !== lb && la > lb === ta < tb) recency += 1;
    }
  }
  return { occasions, right, recency };
}
