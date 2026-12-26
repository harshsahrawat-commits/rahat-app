/**
 * The parent's School calendar in words (app/parent/FamilyCalendar.tsx), from
 * GET /api/parent/calendar (lib/calendar/parent.ts, familyCalendar): what is
 * coming in the next 30 days, every month with its days, and the Saturdays
 * each child's Class opens. A day names the children it is for when the
 * family has more than one child, and a parent-teacher meeting each child's
 * time when the school gives times by roll number (lib/calendar/ptm-times.ts).
 * Pure, so it is tested (calendar-view.test.ts).
 */

import { addDays } from "@/lib/calendar/days";
import type { FamilyCalendar, FamilyDay } from "@/lib/calendar/parent";
import { PTM_WORDS } from "@/lib/calendar/ptm-times";
import { KIND_LABEL, SATURDAYS_SHORT } from "@/lib/calendar/words";
import { dayInWords, rangeInWords } from "@/lib/school/dates";
import { PARENT_COPY } from "./copy";

/** How far ahead "Coming up" looks, in days, as on the staff page. */
export const COMING_UP_DAYS = 30;

const COPY = PARENT_COPY.calendar;

/** A day as the page shows it: its name, then its kind, its dates and, for a family of several, whose. */
export type FamilyDayView = { id: string; name: string; facts: string[]; past: boolean };

/** "Riya", "Riya and Arjun", "Riya, Arjun and Isha". */
function joinNames(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function familyDayView(day: FamilyDay, cal: FamilyCalendar): FamilyDayView {
  const dates = day.startsOn === day.endsOn ? (dayInWords(day.startsOn) ?? day.startsOn) : rangeInWords(day.startsOn, day.endsOn);
  const facts: string[] = [KIND_LABEL[day.kind], dates];
  if (cal.children.length > 1) {
    const names = cal.children.filter((c) => day.studentIds.includes(c.studentId)).map((c) => c.fullName);
    if (names.length > 0) facts.push(`${COPY.forChildren} ${joinNames(names)}`);
  }
  for (const t of day.ptmTimes ?? []) {
    const child = cal.children.find((c) => c.studentId === t.studentId);
    if (child) facts.push(PTM_WORDS.familyLine(child.fullName, t.slot));
  }
  return { id: day.id, name: day.name, facts, past: day.endsOn < cal.today };
}

/** The days from today to 30 days on, a break already under way included. */
export function familyComingUp(cal: FamilyCalendar): FamilyDayView[] {
  const last = addDays(cal.today, COMING_UP_DAYS);
  return cal.days.filter((d) => d.endsOn >= cal.today && d.startsOn <= last).map((d) => familyDayView(d, cal));
}

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** Each month that has a day starting in it, in order: "November 2026". */
export function familyMonths(cal: FamilyCalendar): { key: string; label: string; days: FamilyDayView[] }[] {
  const months = new Map<string, FamilyDayView[]>();
  for (const d of cal.days) {
    const key = d.startsOn.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), familyDayView(d, cal)]);
  }
  return [...months]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, days]) => ({ key, label: MONTH.format(new Date(`${key}-01T00:00:00Z`)), days }));
}

/**
 * The Saturdays each child's Class opens: one line when every child's are the
 * same, else a line for each child; and for a child whose school has no
 * calendar yet, that it hasn't.
 */
export function saturdayLines(cal: FamilyCalendar): string[] {
  const set = cal.children.filter((c) => c.saturdays !== null);
  const unset = cal.children.filter((c) => c.saturdays === null).map((c) => `${c.fullName}${COPY.notSetUp}`);
  const kinds = new Set(set.map((c) => c.saturdays));
  const lines =
    kinds.size === 1
      ? [`${COPY.saturdays} ${SATURDAYS_SHORT[set[0]!.saturdays!]}.`]
      : set.map((c) => `${c.fullName}: ${SATURDAYS_SHORT[c.saturdays!]}`);
  return [...lines, ...unset];
}

/**
 * The side panel's lines: the school week, then the Saturdays. The week line
 * stays only when a child's school has started its calendar; otherwise its
 * "hasn't set up its calendar yet" line stands alone, as on the staff page,
 * so a parent isn't told about the same week twice in two ways (#440).
 */
export function weekLines(cal: FamilyCalendar): string[] {
  const anySet = cal.children.some((c) => c.saturdays !== null);
  return [...(anySet ? [COPY.week] : []), ...saturdayLines(cal)];
}
