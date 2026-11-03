/**
 * One session's calendar put in words for a page, worked out on the server:
 * each day with its dates and Classes in words, each month of the session
 * with its school days for the school as a whole and the days that start in
 * it, the session's school days for each run of Classes, and what is coming
 * in the next few weeks. School set-up's
 * Calendar page (./page.tsx) and the staff School calendar
 * (app/[school]/calendar/page.tsx) both show it.
 *
 * Pure: no Supabase, no React.
 */

import { addDays, countSchoolDays, sessionMonths, type CalendarDay, type SessionCalendar } from "@/lib/calendar/days";
import { dayInWords, rangeInWords } from "@/lib/school/dates";
import type { CalendarCopy } from "./copy";
import { classRuns, countGroups, listInWords, monthInWords, type ClassInOrder } from "./helpers";
import type { DayView } from "./view";

/** A day's dates in words: "14 November 2026", or "6 to 10 November 2026". */
export function datesInWords(d: { startsOn: string; endsOn: string }): string {
  return d.startsOn === d.endsOn ? (dayInWords(d.startsOn) ?? d.startsOn) : rangeInWords(d.startsOn, d.endsOn);
}

/** A day as the pages show it. */
export function dayView(d: CalendarDay, classes: readonly ClassInOrder[], copy: CalendarCopy): DayView {
  return {
    id: d.id,
    kind: d.kind,
    name: d.name,
    startsOn: d.startsOn,
    endsOn: d.endsOn,
    wholeSchool: d.wholeSchool,
    classLevelIds: [...d.classLevelIds],
    marksDueOn: d.marksDueOn,
    marksDueInWords: d.marksDueOn ? (dayInWords(d.marksDueOn) ?? d.marksDueOn) : null,
    datesInWords: datesInWords(d),
    classesInWords: d.wholeSchool ? copy.days.wholeSchool : listInWords(classRuns(new Set(d.classLevelIds), classes)),
  };
}

/** Each month of the session, its school days for the school as a whole, and the days that start in it. */
export function monthsView(
  calendar: SessionCalendar,
  session: { startsOn: string; endsOn: string },
  classes: readonly ClassInOrder[],
  copy: CalendarCopy,
): { key: string; label: string; schoolDays: number; days: DayView[] }[] {
  return sessionMonths(session.startsOn, session.endsOn).map((m) => ({
    key: m.key,
    label: monthInWords(m.key),
    schoolDays: countSchoolDays(calendar, m.from, m.to, null),
    days: calendar.days.filter((d) => d.startsOn.slice(0, 7) === m.key).map((d) => dayView(d, classes, copy)),
  }));
}

/** The session's school days for each run of Classes with the same count, or for the school when it has no Classes. */
export function countsView(
  calendar: SessionCalendar,
  session: { startsOn: string; endsOn: string },
  classes: readonly ClassInOrder[],
  copy: CalendarCopy,
): { classes: string; n: number }[] {
  return classes.length === 0
    ? [{ classes: copy.counts.school, n: countSchoolDays(calendar, session.startsOn, session.endsOn, null) }]
    : countGroups(classes, (id) => countSchoolDays(calendar, session.startsOn, session.endsOn, id));
}

/** How far ahead "Coming up" looks, in days. */
export const COMING_UP_DAYS = 30;

/** The days from today to COMING_UP_DAYS on, a break already under way included, in the order they start. */
export function comingUpView(calendar: SessionCalendar, today: string, classes: readonly ClassInOrder[], copy: CalendarCopy): DayView[] {
  const last = addDays(today, COMING_UP_DAYS);
  return calendar.days
    .filter((d) => d.endsOn >= today && d.startsOn <= last)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn))
    .map((d) => dayView(d, classes, copy));
}
