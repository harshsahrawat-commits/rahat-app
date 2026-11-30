/**
 * The principal's "CBSE circulars" tile under "Your school at a glance" on
 * the home page (docs/board-circulars.md, "The principal's tile"; the
 * owner's proposal 2 of 27 November 2026: "2 new circulars this week, 1 needs
 * action by 15 December"). The new circulars of the last seven days large,
 * how many still ask the school to act and by when under it, and the way to
 * the Board circulars page, which has no row in the side menu: the tile is
 * the way in.
 *
 * - New this week: a circular whose first showing (firstShownAt, the day the
 *   New tag counts from) falls in the last seven days, today included; one
 *   Rahat is still reading is not counted yet, so it arrives once.
 * - Needs action: the circulars "Waiting for you" holds, after the person's
 *   Done, and those in "For your information" that ask the school to act
 *   with no last date, so the tile and the lists always agree.
 * - When this morning's check of CBSE's site failed, a line says so, so a
 *   quiet tile is never read as a quiet week.
 * - The readings are Rahat's own, so the tile carries "From Rahat" and one
 *   line on why.
 *
 * Pure: no Supabase, no React.
 */

import { addDays, todayInIndia } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import { BELL_COPY, type WaitingItem } from "@/lib/waiting/items";
import { couldntCheckToday, firstShownAt, stillReading } from "./items";
import type { BoardCircular } from "./read";

/** Days the tile counts as "this week": today and the six before. */
export const WEEK_DAYS = 7;

export type CircularsTile = { newThisWeek: number; actBy: string[]; noDate: number; couldntCheck: boolean } | { failed: true };

export const CIRCULARS_TILE_WORDS = {
  label: "CBSE circulars",
  fromRahat: BELL_COPY.fromRahat,
  why: "Rahat reads CBSE's site each morning and says which circulars ask your school to act.",
  newThisWeek: (n: number) => (n === 1 ? "new circular this week" : "new circulars this week"),
  noneNew: "No new circulars this week",
  oneToAct: (day: string) => `1 needs action by ${formatDate(day)}`,
  manyToAct: (n: number, day: string) => `${n} need action, the first by ${formatDate(day)}`,
  toActNoDate: (n: number) => `${n} ${n === 1 ? "needs" : "need"} action, no last date given`,
  nothingToAct: "Nothing to act on",
  couldntCheck: "Rahat couldn't check CBSE's site today.",
  failed: "Couldn't read the CBSE circulars. Reload the page to try again.",
  see: "See every circular",
} as const;

/** Whether a "Waiting for you" item is a circular to act on (lib/board-circulars/items.ts gives its key). */
function isCircularToAct(item: Pick<WaitingItem, "key">): boolean {
  return item.key.startsWith("circular:") && item.key.endsWith(":act-by");
}

/**
 * The tile from the person's circulars, their "Waiting for you" (after Done),
 * their "For your information" and the watcher's last check of CBSE's site.
 */
export function circularsTile(
  circulars: readonly BoardCircular[],
  waiting: readonly Pick<WaitingItem, "key" | "dueOn">[],
  information: readonly { key: string }[],
  today: string,
  lastCheck: { checkedAt: string; failed: boolean } | null,
): CircularsTile {
  const from = addDays(today, -(WEEK_DAYS - 1));
  const newThisWeek = circulars.filter((c) => {
    if (stillReading(c, today)) return false;
    const day = todayInIndia(new Date(firstShownAt(c)));
    return day >= from && day <= today;
  }).length;
  const actBy = waiting
    .filter(isCircularToAct)
    .flatMap((i) => (i.dueOn ? [i.dueOn] : []))
    .sort();
  // A circular that asks the school to act with no last date is in "For your information" (key "circular:<id>").
  const noDateKeys = new Set(circulars.filter((c) => c.reading?.action === "no_date").map((c) => `circular:${c.id}`));
  const noDate = information.filter((i) => noDateKeys.has(i.key)).length;
  return { newThisWeek, actBy, noDate, couldntCheck: couldntCheckToday(lastCheck, today) };
}

export type CircularsTileWords = {
  label: string;
  /** "From Rahat" and its one-line reason; null when the read failed. */
  fromRahat: string | null;
  why: string | null;
  count: string | null;
  line: string;
  detail: string | null;
  note: string | null;
  failed: boolean;
};

/** What the tile says. */
export function circularsTileWords(tile: CircularsTile): CircularsTileWords {
  const w = CIRCULARS_TILE_WORDS;
  if ("failed" in tile) return { label: w.label, fromRahat: null, why: null, count: null, line: w.failed, detail: null, note: null, failed: true };
  const n = tile.newThisWeek;
  const first = tile.actBy[0];
  const toAct = tile.actBy.length + tile.noDate;
  return {
    label: w.label,
    fromRahat: w.fromRahat,
    why: w.why,
    count: n > 0 ? String(n) : null,
    line: n > 0 ? w.newThisWeek(n) : w.noneNew,
    detail: toAct === 0 ? w.nothingToAct : first === undefined ? w.toActNoDate(toAct) : toAct === 1 ? w.oneToAct(first) : w.manyToAct(toAct, first),
    note: tile.couldntCheck ? w.couldntCheck : null,
    failed: false,
  };
}
