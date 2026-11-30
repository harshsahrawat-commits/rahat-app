/**
 * The line under a notice's deadline when that day is already shut for everyone
 * the notice reaches (#985): the form names the day and why, and the next open
 * day, the way the meeting form names a closed day. The teacher may keep the
 * date.
 *
 * "Shut" follows the same rule as the re-check of a sent notice
 * (openForAny in lib/recheck/dated.ts): a notice to Classes is shut only when
 * every Class it reaches is closed that day; a notice to the whole school, to
 * staff, or to a group or a child whose Class is not known here, asks the
 * school as a whole.
 *
 * Pure: the closed days are read by the page (lib/calendar/words.ts, closedWhy).
 */

import { addDays } from "@/lib/calendar/days";
import { dayWithWeekday } from "@/lib/school/dates";

/**
 * A day on which the school, or some Class, is closed, with its reason in
 * words ("Diwali break"): `why` for the school as a whole (null when it is
 * open), `classes` for each Class level that is closed that day.
 */
export type ClosedDay = { day: string; why: string | null; classes: Readonly<Record<string, string>> };

/** How far past a closed deadline the next open day is looked for: a long break is still named. */
const LOOK_AHEAD = 60;

/** Why the day is shut for everyone reached, or null when it is open for at least one of them. */
function shutWhy(entry: ClosedDay | undefined, classLevelIds: readonly string[] | null): string | null {
  if (!entry) return null;
  if (classLevelIds === null || classLevelIds.length === 0) return entry.why;
  const reasons = classLevelIds.map((id) => entry.classes[id]);
  return reasons.every((r) => r !== undefined) ? reasons[0]! : null;
}

/**
 * `classLevelIds` are the Classes the notice reaches (null: the school as a
 * whole). `until` is the last day the closed days were read for: a next open
 * day beyond it is not named, since it could be closed too.
 */
export function dueClosedNote(
  dueOn: string,
  closed: readonly ClosedDay[],
  classLevelIds: readonly string[] | null,
  until: string,
  words: (day: string, why: string, next: string | null) => string,
): string | null {
  if (!dueOn) return null;
  const byDay = new Map(closed.map((c) => [c.day, c] as const));
  const why = shutWhy(byDay.get(dueOn), classLevelIds);
  if (why === null) return null;
  let next: string | null = null;
  for (let d = addDays(dueOn, 1), i = 0; i < LOOK_AHEAD && d <= until; d = addDays(d, 1), i += 1) {
    if (shutWhy(byDay.get(d), classLevelIds) === null) {
      next = d;
      break;
    }
  }
  return words(dayWithWeekday(dueOn) ?? dueOn, why, next ? (dayWithWeekday(next) ?? next) : null);
}
