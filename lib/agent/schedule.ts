/**
 * When a scheduled task runs next (the Rahat bar, step 16; docs/rahat-bar.md,
 * decisions 5 and 17): "every Friday at 3 pm" or "on Monday, 9 November
 * 2026 at 7:30 am", in Indian time, skipping the days the whole school is
 * closed (holidays, breaks, Saturdays off, Sundays, as the school calendar
 * says) and keeping out of the school's quiet hours.
 *
 * A time the person types ("3 pm", "15:30", "7.30 am") is read here too, and
 * written back the way Rahat writes a time of day ("3 pm", "7:30 am").
 *
 * Pure: no Supabase, no React. The closed days are handed in as a question
 * ("is the school closed on this date?"), which the caller answers from the
 * school calendar (lib/calendar/days.ts, schoolDayIn).
 */

import { addDays, todayInIndia } from "@/lib/attendance/register";
import type { QuietHours } from "@/lib/settings/registry";

/** The days of the week a task can run on, Monday to Saturday: the school is never open on a Sunday by its own week. */
export const TASK_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type TaskDay = (typeof TASK_DAYS)[number];

export const DAY_NAMES: Record<TaskDay, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
};

/** A day's number as rahat_scheduled_tasks.weekdays keeps it: 1 Monday to 7 Sunday. */
export const DAY_NUMBER: Record<TaskDay, number> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

/** When a task runs: on some days of the week, or once on one date; at one time of day ("15:30", 24-hour, Indian time). */
export type TaskWhen = { weekdays: readonly number[]; onDate: string | null; at: string };

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Whether a string is a time of day as Rahat keeps one: "07:30", "15:00". */
export function isClock(at: string): boolean {
  return HHMM.test(at);
}

/**
 * A time of day as a person types it, as "HH:MM": "3 pm", "3:30 pm",
 * "3.30pm", "15:30", "7 am", "noon". Null when it is not one: "15" alone, "25:00",
 * "13 pm".
 */
export function readClock(typed: string): string | null {
  const s = typed.trim().toLowerCase().replace(/\s+/g, " ");
  if (s === "noon" || s === "midday") return "12:00";
  if (s === "midnight") return "00:00";
  const m = /^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/.exec(s);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] === undefined ? 0 : Number(m[2]);
  const half = m[3] ? m[3][0] : null;
  if (minute > 59) return null;
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = half === "a" ? hour % 12 : (hour % 12) + 12;
  } else if (m[2] === undefined || hour > 23) {
    // "15" alone could be a date or a count: a time needs its minutes or am/pm.
    return null;
  }
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** "15:30" as "3:30 pm", "07:00" as "7 am", "12:00" as "12 pm" (the briefing's own way, briefing.ts clockInWords). */
export function clockWords(at: string): string {
  const [h, m] = at.split(":").map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

const minutes = (at: string) => {
  const [h, m] = at.split(":").map(Number);
  return h * 60 + m;
};

/** Whether a time of day falls inside the school's quiet hours, which may run past midnight (9 pm to 6 am). */
export function insideQuiet(at: string, quiet: QuietHours | null): boolean {
  if (!quiet) return false;
  const t = minutes(at);
  const from = minutes(quiet.from);
  const to = minutes(quiet.to);
  return from < to ? t >= from && t < to : t >= from || t < to;
}

/** The moment a date's time of day is in India ("2026-11-06", "15:00"). */
export function inIndia(date: string, at: string): Date {
  return new Date(`${date}T${at}:00+05:30`);
}

/** The time of day a moment is in India, as "HH:MM". */
export function clockInIndia(at: Date): string {
  const shifted = new Date(at.getTime() + 330 * 60_000);
  return `${String(shifted.getUTCHours()).padStart(2, "0")}:${String(shifted.getUTCMinutes()).padStart(2, "0")}`;
}

/** Where quiet hours that hold a date's time of day end: the same morning, or the next one when they began that evening. */
function quietEnds(date: string, at: string, quiet: QuietHours): Date {
  const wraps = minutes(quiet.from) >= minutes(quiet.to);
  const nextMorning = wraps && minutes(at) >= minutes(quiet.from);
  return inIndia(nextMorning ? addDays(date, 1) : date, quiet.to);
}

/**
 * When the quiet hours a moment falls inside end, or null when it falls
 * outside them: Rahat's clock holds an away run to then (./due.ts).
 */
export function quietEndAfter(now: Date, quiet: QuietHours | null): Date | null {
  const at = clockInIndia(now);
  if (!quiet || !insideQuiet(at, quiet)) return null;
  return quietEnds(todayInIndia(now), at, quiet);
}

/** A date's day of the week, 1 Monday to 7 Sunday. */
function isoWeekday(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** How far the search for the next run goes: a year, so a school closed for good can't loop. */
const SEARCH_DAYS = 366;

export type ScheduleRules = {
  /** Whether the whole school is closed on a date (YYYY-MM-DD). */
  closed(date: string): boolean;
  quiet: QuietHours | null;
};

/**
 * The first run after a moment: the next of the task's days (or its one
 * date) when the school is open whose own time comes after the moment, at
 * that time, or at the end of the quiet hours when its time falls inside
 * them. A day is counted by its own time, not the moved one, so a day whose
 * run already happened in the evening is never run again the next morning.
 * Null when there is none: the one date has passed or the school is closed
 * that day, or no day of the task's comes within a year.
 */
export function nextRun(after: Date, when: TaskWhen, rules: ScheduleRules): Date | null {
  if (!isClock(when.at)) return null;
  const at = (date: string) => (insideQuiet(when.at, rules.quiet) ? quietEnds(date, when.at, rules.quiet!) : inIndia(date, when.at));
  const comes = (date: string) => inIndia(date, when.at).getTime() > after.getTime();
  if (when.onDate !== null) {
    if (rules.closed(when.onDate)) return null;
    return comes(when.onDate) ? at(when.onDate) : null;
  }
  if (when.weekdays.length === 0) return null;
  const days = new Set(when.weekdays);
  const today = todayInIndia(after);
  for (let i = 0, d = today; i < SEARCH_DAYS; i++, d = addDays(d, 1)) {
    if (!days.has(isoWeekday(d)) || rules.closed(d)) continue;
    if (comes(d)) return at(d);
  }
  return null;
}

/** The days of a weekly task, as the weekdays column keeps them, sorted. */
export function weekdaysOf(days: Partial<Record<TaskDay, boolean>>): number[] {
  return TASK_DAYS.filter((d) => days[d] === true).map((d) => DAY_NUMBER[d]);
}

/** "Monday, Wednesday and Friday". */
function listWords(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const DAY_FORMAT = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** "2026-11-09" as "Monday, 9 November 2026". */
export function dateWords(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  const p = Object.fromEntries(DAY_FORMAT.formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.weekday}, ${p.day} ${p.month} ${p.year}`;
}

/** When a task runs, in words: "Every Friday at 3 pm", "Every weekday, Monday to Friday, at 7:30 am", "On Monday, 9 November 2026 at 7:30 am". */
export function whenWords(when: { weekdays: readonly number[]; onDate: string | null; at: string }): string {
  const time = isClock(when.at) ? clockWords(when.at) : when.at;
  if (when.onDate !== null) return `On ${dateWords(when.onDate)} at ${time}`;
  const set = new Set(when.weekdays);
  const has = (ns: number[]) => ns.length === set.size && ns.every((n) => set.has(n));
  if (has([1, 2, 3, 4, 5])) return `Every weekday, Monday to Friday, at ${time}`;
  if (has([1, 2, 3, 4, 5, 6])) return `Every day, Monday to Saturday, at ${time}`;
  const names = TASK_DAYS.filter((d) => set.has(DAY_NUMBER[d])).map((d) => DAY_NAMES[d]);
  return `Every ${listWords(names)} at ${time}`;
}

/** A run's moment in words, for the scheduled tasks page: "Friday, 6 November 2026 at 3 pm". */
export function runWords(at: Date): string {
  return `${dateWords(todayInIndia(at))} at ${clockWords(clockInIndia(at))}`;
}
