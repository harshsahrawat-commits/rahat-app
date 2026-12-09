// The pure rules behind journeys/school-day.ts, kept apart so `npm test` can
// check them without a database (school-day-rule.test.ts).
//
// Several journeys need today to be a school day: a Class teacher takes the
// attendance register today, a teacher is named for today. A run on a Sunday
// or on a holiday would then fail for the wrong reason. So before the
// journeys start, the test school gets a working day for today, the way an
// admin adds a working Sunday in the school calendar (lib/calendar/days.ts:
// an "open" day overrides the week; a session's calendar starts with its
// whole-school week). Only ever on the local test stack.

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

/** Sunday, by the plain calendar date ("2026-12-13"), read in UTC so no time zone moves it. */
export function isSunday(date: string): boolean {
  return new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
}

/**
 * What the test school needs so that `date` is a school day: nothing on an
 * ordinary open day; on a Sunday or a day a holiday closes, a working day for
 * that date, and first the whole-school week when the session has none (the
 * seed has none, and without it Rahat keeps its old rule, which ignores
 * calendar days). The week added is "every Saturday open", the old rule's own
 * week, so no other day changes.
 */
export function workingDayNeeded(date: string, closedByHoliday: boolean, hasWeek: boolean): { addWeek: boolean; addWorkingDay: boolean } {
  const closed = isSunday(date) || (hasWeek && closedByHoliday);
  return { addWeek: closed && !hasWeek, addWorkingDay: closed };
}

/** The working day's name, as the calendar shows it. */
export const WORKING_DAY_NAME = "Working day for the user journeys";
