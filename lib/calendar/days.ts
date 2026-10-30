/**
 * Which days a school is open, read from its session calendar (the school
 * calendar flow, step 1; migration 20261030140000_school_calendar.sql states
 * the same rule in its header, and its parent read returns what this needs).
 *
 *   - A session with no whole-school week has no calendar yet, and Rahat
 *     keeps its old rule: Sundays are off, every other day counts.
 *   - Otherwise Monday to Friday are school days and Sunday is not; Saturdays
 *     follow the Class's own week, or the school's: every one, none, the 2nd
 *     and 4th off, or the 1st and 3rd off (the 5th Saturday of a month is
 *     open under both of those).
 *   - A holiday or break (closed) or a working day (open) that covers the date
 *     overrides the week. When several cover it, the narrowest wins: one for
 *     chosen Classes before one for the whole school, then the shorter, then
 *     the later added (a closure for heavy rain on a working Saturday).
 *   - Exam weeks, PTMs and events never close the school.
 *
 * Pure: plain calendar days ("2026-11-06"), read in UTC so no time zone can
 * move a day; no Supabase, no React. Tested in days.test.ts.
 */

export const SATURDAYS = ["all", "none", "second_fourth_off", "first_third_off"] as const;
export type Saturdays = (typeof SATURDAYS)[number];

export const DAY_KINDS = ["closed", "open", "exam", "ptm", "event"] as const;
export type DayKind = (typeof DAY_KINDS)[number];

/** The longest name a calendar day takes (calendar_days_name_check). */
export const DAY_NAME_LIMIT = 80;

/** How many days after an exam week's last day its marks may be due (calendar_marks_due). */
export const MARKS_DUE_WITHIN = 90;

export function isSaturdays(value: unknown): value is Saturdays {
  return typeof value === "string" && (SATURDAYS as readonly string[]).includes(value);
}

export function isDayKind(value: unknown): value is DayKind {
  return typeof value === "string" && (DAY_KINDS as readonly string[]).includes(value);
}

/** One row of calendar_days that has not been removed, with its Classes. */
export type CalendarDay = {
  id: string;
  kind: DayKind;
  name: string;
  startsOn: string;
  endsOn: string;
  /** False: only the Classes in classLevelIds. */
  wholeSchool: boolean;
  classLevelIds: readonly string[];
  /** An exam week's date for the marks of every test held in it. */
  marksDueOn: string | null;
  /** When it was added: the later of two equal rules wins. */
  createdAt: string;
};

/** A session's calendar as the readers need it. */
export type SessionCalendar = {
  /** The whole school's Saturdays; null while the session has no calendar. */
  saturdays: Saturdays | null;
  /** The Classes with Saturdays of their own. */
  classSaturdays: ReadonlyMap<string, Saturdays>;
  days: readonly CalendarDay[];
};

/** Why a day is open or closed, so a screen can say so ("Second Saturday"). */
export type DayAnswer =
  | { open: boolean; why: "no_calendar" | "week" | "sunday" }
  | { open: false; why: "saturday_off"; saturday: number }
  | { open: boolean; why: "day"; day: CalendarDay };

function utc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

/** The day after, or n days on: "2026-11-06" + 1 is "2026-11-07". */
export function addDays(iso: string, n: number): string {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** How many days from a to b: 0 for the same day. */
export function daysBetween(a: string, b: string): number {
  return Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);
}

/** Which Saturday of its month a date is: 1 for the 1st to the 7th, up to 5. */
export function saturdayOfMonth(iso: string): number {
  return Math.ceil(utc(iso).getUTCDate() / 7);
}

/** Whether the school opens on the nth Saturday of a month under this week. */
export function saturdayOpen(saturdays: Saturdays, n: number): boolean {
  switch (saturdays) {
    case "all":
      return true;
    case "none":
      return false;
    case "second_fourth_off":
      return n !== 2 && n !== 4;
    case "first_third_off":
      return n !== 1 && n !== 3;
  }
}

/** Whether a calendar day reaches this Class; with no Class, only whole-school days do. */
export function reaches(day: Pick<CalendarDay, "wholeSchool" | "classLevelIds">, classLevelId: string | null): boolean {
  return day.wholeSchool || (classLevelId !== null && day.classLevelIds.includes(classLevelId));
}

/** The narrower of two rules for the same date: chosen Classes, then shorter, then later added. */
function narrower(a: CalendarDay, b: CalendarDay): CalendarDay {
  if (a.wholeSchool !== b.wholeSchool) return a.wholeSchool ? b : a;
  const lengthA = daysBetween(a.startsOn, a.endsOn);
  const lengthB = daysBetween(b.startsOn, b.endsOn);
  if (lengthA !== lengthB) return lengthA < lengthB ? a : b;
  return a.createdAt >= b.createdAt ? a : b;
}

/**
 * Whether the school is open on a date for a Class (or, with no Class, for
 * the school as a whole: its own week and its whole-school days only).
 */
export function schoolDay(calendar: SessionCalendar | null, date: string, classLevelId: string | null): DayAnswer {
  const weekday = utc(date).getUTCDay();
  if (!calendar || calendar.saturdays === null) return { open: weekday !== 0, why: "no_calendar" };

  let rule: CalendarDay | null = null;
  for (const day of calendar.days) {
    if (day.kind !== "closed" && day.kind !== "open") continue;
    if (day.startsOn > date || day.endsOn < date || !reaches(day, classLevelId)) continue;
    rule = rule ? narrower(rule, day) : day;
  }
  if (rule) return { open: rule.kind === "open", why: "day", day: rule };

  if (weekday === 0) return { open: false, why: "sunday" };
  if (weekday === 6) {
    const saturdays = (classLevelId !== null ? calendar.classSaturdays.get(classLevelId) : undefined) ?? calendar.saturdays;
    const n = saturdayOfMonth(date);
    if (!saturdayOpen(saturdays, n)) return { open: false, why: "saturday_off", saturday: n };
  }
  return { open: true, why: "week" };
}

/** A session's calendar with the session's dates, so a reader can find the one a date falls in. */
export type DatedCalendar = { startsOn: string; endsOn: string; calendar: SessionCalendar };

/**
 * Whether the school is open on a date for a Class, by the calendar of the
 * session the date falls in; outside every session, Rahat's old rule.
 */
export function schoolDayIn(calendars: readonly DatedCalendar[], date: string, classLevelId: string | null): DayAnswer {
  const session = calendars.find((c) => c.startsOn <= date && date <= c.endsOn);
  return schoolDay(session?.calendar ?? null, date, classLevelId);
}

/** How far a search for a school day goes: a year, so a calendar closed for good can't loop. */
const SEARCH_DAYS = 366;

/** The first school day on or after a date; the date itself when none comes within a year. */
export function nextSchoolDay(calendars: readonly DatedCalendar[], date: string, classLevelId: string | null): string {
  for (let i = 0, d = date; i < SEARCH_DAYS; i++, d = addDays(d, 1)) {
    if (schoolDayIn(calendars, d, classLevelId).open) return d;
  }
  return date;
}

/**
 * The school day n school days before a date, the date itself not counted:
 * in an ordinary week 2 before Thursday is Tuesday, and 2 before Monday is
 * Thursday when Saturday is off. The date itself when n is 0, or when no
 * school day comes within a year.
 */
export function schoolDaysBefore(calendars: readonly DatedCalendar[], date: string, n: number, classLevelId: string | null): string {
  let left = n;
  for (let i = 0, d = date; left > 0 && i < SEARCH_DAYS; i++) {
    d = addDays(d, -1);
    if (schoolDayIn(calendars, d, classLevelId).open && --left === 0) return d;
  }
  return date;
}

/**
 * The "Marks due by" of an exam week that covers a day, for a test of these
 * Classes: one for some of them before one for the whole school, then the
 * later added. Null when no exam week with a date covers it.
 */
export function examMarksDue(calendars: readonly DatedCalendar[], date: string, classLevelIds: readonly string[]): string | null {
  const session = calendars.find((c) => c.startsOn <= date && date <= c.endsOn);
  const weeks = (session?.calendar.days ?? []).filter(
    (d) =>
      d.kind === "exam" &&
      d.marksDueOn !== null &&
      d.startsOn <= date &&
      date <= d.endsOn &&
      (d.wholeSchool || d.classLevelIds.some((id) => classLevelIds.includes(id))),
  );
  weeks.sort((a, b) => Number(a.wholeSchool) - Number(b.wholeSchool) || b.createdAt.localeCompare(a.createdAt));
  return weeks[0]?.marksDueOn ?? null;
}

/** The school days from one date to another, both included. */
export function countSchoolDays(
  calendar: SessionCalendar | null,
  from: string,
  to: string,
  classLevelId: string | null,
): number {
  let n = 0;
  for (let date = from; date <= to; date = addDays(date, 1)) {
    if (schoolDay(calendar, date, classLevelId).open) n += 1;
  }
  return n;
}

/** A month of a session, cut to the session's dates. */
export type SessionMonth = { key: string; from: string; to: string };

/** The months a session runs through, in order: "2026-04" from its first day. */
export function sessionMonths(startsOn: string, endsOn: string): SessionMonth[] {
  const months: SessionMonth[] = [];
  let from = startsOn;
  while (from <= endsOn) {
    const d = utc(from);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    const to = last < endsOn ? last : endsOn;
    months.push({ key: from.slice(0, 7), from, to });
    from = addDays(to, 1);
  }
  return months;
}
