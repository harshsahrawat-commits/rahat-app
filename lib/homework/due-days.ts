/**
 * The days a class can have homework due on: a day after today, inside the
 * class's year, on which the school is open for its Class (the owner's plan of
 * 22 December 2026, check 7: Mrs Rao cannot pick Sunday 10 January, or a day
 * the school calendar closes for Class 4).
 *
 * The database decides (homework_due_day_open(), migration 20261223110000);
 * this works the same answer out for the form, so a teacher hears why a day
 * will not do as she picks it. supabase/rls.integration.test.ts compares the
 * two over a whole year.
 *
 * Pure: no Supabase, no React.
 */

import { addDays, schoolDay, type DatedCalendar } from "@/lib/calendar/days";
import { closedWhy } from "@/lib/calendar/words";

/** What the form needs of one class's calendar, small enough to send to it. */
export type DueDays = {
  /** Tomorrow, or the first day of a year still ahead. */
  first: string;
  /** Whether that is the first day of a year still ahead. */
  yearAhead: boolean;
  /** The last day of the class's year. */
  last: string;
  /** The closed days between the two, each with why: "Sunday", "Second Saturday", "Diwali break". */
  closed: Record<string, string>;
};

/** The due days of a teaching group, from its year's calendar and its Class's own days (null: it has no Section, so the whole school's). */
export function dueDays(year: DatedCalendar, classLevelId: string | null, today: string): DueDays {
  const tomorrow = addDays(today, 1);
  const yearAhead = year.startsOn > tomorrow;
  const first = yearAhead ? year.startsOn : tomorrow;
  const closed: Record<string, string> = {};
  for (let day = first; day <= year.endsOn; day = addDays(day, 1)) {
    const why = closedWhy(schoolDay(year.calendar, day, classLevelId));
    if (why !== null) closed[day] = why;
  }
  return { first, yearAhead, last: year.endsOn, closed };
}

export type DueDayProblem =
  | { why: "early" }
  | { why: "before_year"; first: string }
  | { why: "after_year"; last: string }
  | { why: "closed"; name: string };

/** Why homework cannot be due on a day for a class, or null when it can. */
export function dueDayProblem(days: DueDays, day: string): DueDayProblem | null {
  if (day < days.first) return days.yearAhead ? { why: "before_year", first: days.first } : { why: "early" };
  if (day > days.last) return { why: "after_year", last: days.last };
  const name = days.closed[day];
  return name === undefined ? null : { why: "closed", name };
}

/** The first day homework can be due on for every one of these classes, or null when their years have none left. */
export function firstDueDay(classes: readonly DueDays[]): string | null {
  if (classes.length === 0) return null;
  const last = classes.map((c) => c.last).reduce((a, b) => (a < b ? a : b));
  const first = classes.map((c) => c.first).reduce((a, b) => (a > b ? a : b));
  for (let day = first; day <= last; day = addDays(day, 1)) {
    if (classes.every((c) => dueDayProblem(c, day) === null)) return day;
  }
  return null;
}

/**
 * The day the form starts with: the first one open for every class ticked.
 * With none ticked yet, the first day open for any class of hers, so a class
 * closed for weeks, or one of a year still ahead, never moves the day for the
 * others. Null when there is no such day, and she picks it herself.
 */
export function startingDueDay(ticked: readonly DueDays[], all: readonly DueDays[]): string | null {
  if (ticked.length > 0) return firstDueDay(ticked);
  return all.flatMap((c) => firstDueDay([c]) ?? []).sort()[0] ?? null;
}
