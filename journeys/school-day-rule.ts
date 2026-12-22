// The pure rules behind journeys/school-day.ts, kept apart so `npm test` can
// check them without a database (school-day-rule.test.ts).
//
// Several journeys need today to be a school day: a Class teacher takes the
// attendance register today, a teacher is named for today. A run on a Sunday,
// a Saturday the school takes off or a holiday would then fail for the wrong
// reason. So before the journeys start, the test school gets a working day
// for today, the way an admin adds a working Sunday in the school calendar.
// Whether a day is open is decided by Rahat's own rule (lib/calendar/days.ts),
// never worked out again here. Only ever on the local test stack.
import { addDays, schoolDay, type SessionCalendar } from "../lib/calendar/days";

/** True when an address is the local test stack's database, never a hosted one. */
export function isLocalDatabase(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") return false;
  return parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
}

/** The Classes, of those given, for which `date` is not a school day by the session's calendar (null: none yet). */
export function closedClasses(calendar: SessionCalendar | null, date: string, classLevelIds: readonly string[]): string[] {
  return classLevelIds.filter((id) => !schoolDay(calendar, date, id).open);
}

/**
 * The first day after today, inside the session, that is a school day for
 * every Class given, by Rahat's rule; null when there is none (today is the
 * session's last school day). Journeys that need a later day (leave, a
 * notice's deadline) take it from the kit's nextSchoolDay().
 */
export function nextOpenDay(calendar: SessionCalendar | null, today: string, sessionEndsOn: string, classLevelIds: readonly string[]): string | null {
  for (let date = addDays(today, 1); date <= sessionEndsOn; date = addDays(date, 1)) {
    if (closedClasses(calendar, date, classLevelIds).length === 0) return date;
  }
  return null;
}

/**
 * Whether the session needs its whole-school week first: a working day counts
 * only once a session has a calendar, which starts with its week (the seed
 * has none, so a Sunday is closed by Rahat's old rule).
 */
export function needsWeek(calendar: SessionCalendar | null): boolean {
  return calendar === null || calendar.saturdays === null;
}

const DAY_MS = 24 * 60 * 60_000;
/** India is 5 hours 30 minutes ahead of UTC all year. */
const INDIA_AHEAD_MS = 330 * 60_000;

/**
 * How long, in milliseconds, a walk waits before it starts so that midnight in
 * India does not fall inside it: nothing while the day still holds
 * `minutesNeeded`, otherwise until just after midnight. Rahat's "today" comes
 * from the real clock of its server and database, which the walk cannot set,
 * so a walk that began on one day and ended on the next found yesterday's
 * attendance register "not taken" and leave for "tomorrow" asked on the day
 * itself (#1677).
 */
export function waitForNewDay(now: Date, minutesNeeded: number): number {
  const left = DAY_MS - ((now.getTime() + INDIA_AHEAD_MS) % DAY_MS);
  return left < minutesNeeded * 60_000 ? left + 5_000 : 0;
}

/** The working day's name, as the calendar shows it. */
export const WORKING_DAY_NAME = "Working day for the user journeys";
