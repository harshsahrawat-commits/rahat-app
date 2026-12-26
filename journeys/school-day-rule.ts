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

/**
 * The last day a family gives in journey 41: two weeks from today, but never past the last day Rahat asks for CBSE
 * (board_form_window()) while those days run. A child who is still here after it is registered too, so from 18 October
 * both forms would be asked for at one moment, and the family's item names only one of them.
 */
export function leavesWithinTwoWeeks(today: string, cbse: { opens: string; closes: string }): string {
  const inTwoWeeks = addDays(today, 14);
  const cbseAsks = today >= cbse.opens && today <= cbse.closes;
  return cbseAsks && inTwoWeeks > cbse.closes ? cbse.closes : inTwoWeeks;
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

/** The working day's name, as the calendar shows it. */
export const WORKING_DAY_NAME = "Working day for the user journeys";
