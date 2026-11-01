/**
 * The two guesses Rahat makes inside a page once a person's own month has
 * shown them right (habits, capability 4; docs/habits-plan.md, decisions 7
 * and 8): the pre-fill by habit in "Take attendance for another class", and
 * the tie-break in "Waiting for you", which puts work equally urgent and due
 * the same day in the order the person usually opens it, in place of the
 * alphabetical last step (Q1 a of the habits brief, 31 October 2026).
 *
 * The night switches each on for a person as a change Rahat made, with "Put
 * it back" beside it, once its silent score passes and a habit gives it work
 * (habits_switch_guesses(), migration 20261101120000_habits_nightly.sql).
 * The page then guesses by the same rules the night scored, from the habits
 * the person's latest summary shows, so what the person sees is what was
 * measured, and nothing rests on a habit before it is shown.
 *
 * Pure, so the rules are tested without a database; the reads are
 * app/[school]/guesses.ts's.
 */

import { inOrder, type WaitingItem } from "@/lib/waiting/items";
import { WEEKDAYS } from "./quick-links";
import { hrefFor, isScreen, isSubjectKind, isUuid, type SubjectKind } from "./screens";

/** A Section's register: the one screen the pre-fill guesses for. */
export const REGISTER_SCREEN = "/sections/[sectionId]/attendance";

/** The two guesses, as habit_arrangement.key holds their change rows. */
export const GUESS_KEYS = ["prefill", "order"] as const;

/** One habit of a summary (habit_summaries.habits), as the page reads it. */
export type SummaryHabit = {
  key: string;
  screen: string;
  subjectKind: SubjectKind | null;
  subjectId: string | null;
  /** 1 (Monday) to 7 (Sunday) for a weekday's habit; null for most days. */
  weekday: number | null;
  /** The usual hour, 0 to 23, in India. */
  hour: number;
  /** On how many of the person's days it held. */
  days: number;
};

/** What the page needs: each guess's change in force (its id) or null, and the habits it guesses from. */
export type Guesses = {
  order: string | null;
  prefill: string | null;
  habits: SummaryHabit[];
};

export const NO_GUESSES: Guesses = { order: null, prefill: null, habits: [] };

const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

const whole = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;

/** The habits of a summary, leaving out anything that is not one the night writes. */
export function parseHabits(value: unknown): SummaryHabit[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((e): SummaryHabit[] => {
    const h = asRecord(e);
    const hour = whole(h.hour, 0, 23);
    const days = whole(h.days, 0, 1000);
    const weekday = h.weekday === undefined || h.weekday === null ? null : whole(h.weekday, 1, 7);
    const subjectId = h.subject_id === undefined || h.subject_id === null ? null : isUuid(h.subject_id) ? h.subject_id.toLowerCase() : undefined;
    const subjectKind = subjectId === null ? null : isSubjectKind(h.subject_kind) ? h.subject_kind : undefined;
    if (typeof h.key !== "string" || !isScreen(h.screen) || hour === null || days === null) return [];
    if (subjectId === undefined || subjectKind === undefined) return [];
    if (h.weekday !== undefined && h.weekday !== null && weekday === null) return [];
    return [{ key: h.key, screen: h.screen, subjectKind, subjectId, weekday, hour, days }];
  });
}

/** The ISO weekday of a day "YYYY-MM-DD": 1 for Monday to 7 for Sunday. */
export function isoWeekday(day: string): number {
  const d = new Date(`${day}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/**
 * The Section the chooser opens on today, or null: the one whose register the
 * person takes on this weekday most weeks, other than a Section they take
 * every day (their own Class's, which waits for them in "Waiting for you").
 * The most days first, then the earlier hour, then the Section's id, as
 * habits_guess_scores() picks it.
 */
export function prefillSection(habits: readonly SummaryHabit[], today: string): string | null {
  const weekday = isoWeekday(today);
  const own = new Set(
    habits.filter((h) => h.screen === REGISTER_SCREEN && h.weekday === null && h.subjectId).map((h) => h.subjectId),
  );
  const pick = habits
    .filter((h) => h.screen === REGISTER_SCREEN && h.subjectId && h.weekday === weekday && !own.has(h.subjectId))
    .sort((a, b) => b.days - a.days || a.hour - b.hour || a.subjectId!.localeCompare(b.subjectId!))[0];
  return pick?.subjectId ?? null;
}

/** An address without its query or fragment, for matching an item to a page. */
export function pathOf(href: string): string {
  return href.replace(/[?#].*$/, "");
}

/**
 * Each page the person usually opens today, by its address, at its earliest
 * usual hour: the habits of most days and those of today's weekday, as the
 * night scores the tie-break.
 */
export function usualHours(habits: readonly SummaryHabit[], slug: string, today: string): Map<string, number> {
  const weekday = isoWeekday(today);
  const hours = new Map<string, number>();
  for (const h of habits) {
    if (h.weekday !== null && h.weekday !== weekday) continue;
    const href = hrefFor(slug, h.screen, h.subjectId);
    if (!href) continue;
    const known = hours.get(href);
    if (known === undefined || h.hour < known) hours.set(href, h.hour);
  }
  return hours;
}

/**
 * "Waiting for you" with the tie-break applied when it is switched on: the
 * list in its order, and the change's id when the habit moved something, so
 * its line and "Put it back" show only when the person can see a difference.
 */
export function inHabitOrder<T extends WaitingItem>(
  items: readonly T[],
  today: string,
  slug: string,
  guesses: Guesses,
): { items: T[]; order: string | null } {
  const plain = inOrder(items, today);
  if (!guesses.order) return { items: plain, order: null };
  const hours = usualHours(guesses.habits, slug, today);
  if (hours.size === 0) return { items: plain, order: null };
  const ordered = inOrder(items, today, (item) => hours.get(pathOf(item.href)) ?? null);
  const moved = ordered.some((item, i) => item.key !== plain[i]!.key);
  return { items: ordered, order: moved ? guesses.order : null };
}

/** The guesses' words: one plain line each about what the person did, never the hour itself. */
export const GUESS_COPY = {
  order: "Rahat put work due the same day in the order you usually open it.",
  orderPutBack: "Put back the order of work due the same day",
  prefill: (section: string, weekday: number) =>
    `Rahat chose ${section} because you take its register most ${WEEKDAYS[weekday - 1] ?? "weeks"}.`,
  prefillPutBack: (section: string) => `Put it back: don't choose ${section} by the day`,
  putBack: "Put it back",
  failed: "Couldn't put it back. Try again.",
} as const;
