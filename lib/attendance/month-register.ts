/**
 * A Section's attendance register for one month, as the paper register book
 * has it: a row for each child, a column for each school day with that day's
 * mark, and each child's totals (Harsh, 5 December 2026, audit F-169: "any
 * month's attendance register downloads as Excel and as PDF, so the office
 * can hand 4-A's November register to an inspector"). Pure: the route reads
 * the children, their marks and the school's calendar and hands them here
 * (app/api/sections/[sectionId]/attendance-register/route.ts); the PDF and
 * the Excel file are drawn from this one result (month-register-files.ts),
 * so the two never disagree.
 *
 * WHICH DAYS. A school day of the Section's Class by the school's calendar,
 * from the month's first day to today (a month in progress stops at today:
 * a day to come is not "not marked"). A day the calendar closes still
 * gets a column when someone marked it, so no mark in the register is left
 * out of the file.
 *
 * EACH CELL. The mark; "not_marked" for a child who was in the Section that
 * day with no mark yet; "not_here" for a child who was not in the Section
 * that day (joined later, left earlier). A mark wins over the place: the
 * register holds it, so the file shows it.
 */

import { compareRoll, isAttendanceStatus, type AttendanceStatus } from "@/lib/attendance/register";
import { addDays, sessionMonths, type SessionMonth } from "@/lib/calendar/days";

/** A month of the register: "2026-11" from its first day to its last. */
export type MonthOfRegister = SessionMonth;

const MONTH = /^(20\d{2})-(0[1-9]|1[0-2])$/;

/** The month named by "2026-11", or null for anything that is not a month of a year. */
export function parseMonth(value: unknown): MonthOfRegister | null {
  if (typeof value !== "string") return null;
  const m = MONTH.exec(value);
  if (!m) return null;
  const last = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
  return { key: value, from: `${value}-01`, to: `${value}-${String(last).padStart(2, "0")}` };
}

/** "November 2026". */
export function monthWords(key: string): string {
  const m = MONTH.exec(key);
  if (!m) return key;
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)));
}

/**
 * The months of a school year whose register can be downloaded: those that
 * have begun by today, the newest first, each cut to the school year's days.
 */
export function monthsOffered(session: { startsOn: string; endsOn: string }, today: string): MonthOfRegister[] {
  return sessionMonths(session.startsOn, session.endsOn)
    .filter((m) => m.from <= today)
    .reverse();
}

/** A month cut to the school year's days; null when the two share none. */
export function monthInSession(month: MonthOfRegister, session: { startsOn: string; endsOn: string }): MonthOfRegister | null {
  const from = month.from > session.startsOn ? month.from : session.startsOn;
  const to = month.to < session.endsOn ? month.to : session.endsOn;
  return from <= to ? { key: month.key, from, to } : null;
}

/** The days a child was placed in the Section: from a day to the last day, or no last day yet. */
export type RegisterStretch = { from: string; to: string | null };

export type RegisterChild = { studentId: string; name: string; rollNo: string | null; stretches: readonly RegisterStretch[] };

export type RegisterCell = AttendanceStatus | "not_marked" | "not_here";

/** Days of each kind. Leave and medical leave are counted apart, as the report card keeps the medical days apart. */
export type RegisterTotals = { present: number; absent: number; leave: number; medicalLeave: number };

export type RegisterRow = { studentId: string; name: string; rollNo: string | null; cells: RegisterCell[]; totals: RegisterTotals };

export type MonthRegister = {
  month: MonthOfRegister;
  /** The column days, oldest first. */
  days: string[];
  /** The children, in the order a register is called in. */
  rows: RegisterRow[];
};

/** A mark as the database holds it; one with a status Rahat does not know is left out. */
export type RegisterMarkRow = { studentId: string; day: string; status: string };

export function monthRegister(i: {
  month: MonthOfRegister;
  today: string;
  /** Whether the school is open that day for the Section's Class (schoolDayIn). */
  isSchoolDay: (day: string) => boolean;
  children: readonly RegisterChild[];
  marks: readonly RegisterMarkRow[];
}): MonthRegister {
  const { month, today } = i;

  // A child once, with every stretch read for them.
  const children = new Map<string, RegisterChild>();
  for (const c of i.children) {
    const held = children.get(c.studentId);
    children.set(c.studentId, held ? { ...held, stretches: [...held.stretches, ...c.stretches] } : c);
  }

  const marked = new Map<string, Map<string, AttendanceStatus>>();
  const markedDays = new Set<string>();
  for (const m of i.marks) {
    if (!children.has(m.studentId) || !isAttendanceStatus(m.status)) continue;
    if (m.day < month.from || m.day > month.to || m.day > today) continue;
    const byDay = marked.get(m.studentId) ?? new Map<string, AttendanceStatus>();
    byDay.set(m.day, m.status);
    marked.set(m.studentId, byDay);
    markedDays.add(m.day);
  }

  const days: string[] = [];
  for (let day = month.from; day <= month.to && day <= today; day = addDays(day, 1)) {
    if (i.isSchoolDay(day) || markedDays.has(day)) days.push(day);
  }

  const rows = [...children.values()].sort(compareRoll).map((c): RegisterRow => {
    const totals: RegisterTotals = { present: 0, absent: 0, leave: 0, medicalLeave: 0 };
    const cells = days.map((day): RegisterCell => {
      const mark = marked.get(c.studentId)?.get(day);
      if (mark) {
        if (mark === "present") totals.present++;
        else if (mark === "absent") totals.absent++;
        else if (mark === "approved_leave") totals.leave++;
        else totals.medicalLeave++;
        return mark;
      }
      return c.stretches.some((s) => s.from <= day && (s.to === null || s.to >= day)) ? "not_marked" : "not_here";
    });
    return { studentId: c.studentId, name: c.name, rollNo: c.rollNo, cells, totals };
  });

  return { month, days, rows };
}
