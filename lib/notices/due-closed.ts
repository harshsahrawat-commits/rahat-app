/**
 * The line under a notice's deadline when that day is already shut for the whole
 * school (#985): the form names the day and why, and the next open day, the way
 * the meeting form names a closed day. The teacher may keep the date; families
 * are only being asked for something on a day nobody is at school.
 *
 * Pure: the closed days are read by the page (lib/calendar/words.ts, closedWhy).
 */

import { addDays } from "@/lib/calendar/days";
import { dayWithWeekday } from "@/lib/school/dates";

/** A day the whole school is closed, with its reason in words ("Diwali break"). */
export type ClosedDay = { day: string; why: string };

/** How far past a closed deadline the next open day is looked for: a long break is still named. */
const LOOK_AHEAD = 60;

export function dueClosedNote(
  dueOn: string,
  closed: readonly ClosedDay[],
  words: (day: string, why: string, next: string | null) => string,
): string | null {
  const shut = new Map(closed.map((c) => [c.day, c.why]));
  const why = shut.get(dueOn);
  if (why === undefined) return null;
  let next: string | null = null;
  for (let d = addDays(dueOn, 1), i = 0; i < LOOK_AHEAD; d = addDays(d, 1), i += 1) {
    if (!shut.has(d)) {
      next = d;
      break;
    }
  }
  return words(dayWithWeekday(dueOn) ?? dueOn, why, next ? (dayWithWeekday(next) ?? next) : null);
}
