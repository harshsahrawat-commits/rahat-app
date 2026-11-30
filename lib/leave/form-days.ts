/**
 * The days the staff forms let a person choose: "I can't come today" on the
 * home page and "Mark a teacher absent" on the Substitution page
 * (app/[school]/cover/AbsenceForm.tsx), and Apply for leave and Record leave
 * for someone on the Leave page (app/[school]/leave/ApplyForm.tsx).
 *
 * The forms read their limits from here, and the tenant-isolation suite
 * (supabase/rls.integration.test.ts) compares these same limits with
 * apply_leave() and report_absence() on a real database, so a form that
 * stopped at the wrong day would fail there and not only on the screen
 * (CLAUDE.md, "Tests and checks"). Both functions refuse a day past a last
 * day (leave_after_leaving, absence_after_leaving), so every limit stops at
 * it (#1121, #1124).
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/calendar/days";
import { lastDayTo } from "@/lib/timetable/cover-day";
import { applyWindow } from "./view";

/** An absence starts today or in the 14 days ahead, and lasts 31 days at most (report_absence(), absence_when). */
export const ABSENCE_AHEAD = 14;
export const LONGEST_ABSENCE = 30;
/** A leave lasts a year at most (apply_leave(), staff_leaves_dates_check). */
export const LONGEST_LEAVE = 365;

export type FormDays = {
  /** The earliest and latest first day the form lets her choose. */
  fromMin: string;
  fromMax: string;
  /** The latest last day the form lets her choose, given the first day. */
  toMax: (from: string) => string;
};

/**
 * "I can't come today" (her own) and "Mark a teacher absent" (a colleague's).
 * `leftOn` is the last day of whoever is away: her own, or the colleague
 * chosen (null while nobody is). `keepsLeave` is true for her own form at a
 * school that keeps leave: a day ahead is then leave, sent to apply_leave()
 * and a year long at most, while today stays an absence.
 */
export function absenceFormDays(today: string, leftOn: string | null, keepsLeave: boolean): FormDays {
  return {
    fromMin: today,
    fromMax: lastDayTo(leftOn, addDays(today, ABSENCE_AHEAD)),
    toMax: (from) => lastDayTo(leftOn, addDays(from, keepsLeave && from > today ? LONGEST_LEAVE : LONGEST_ABSENCE)),
  };
}

/**
 * Apply for leave (her own) and Record leave for someone (`recording`).
 * Her own leave is applied for beforehand, so her form opens on tomorrow;
 * on her last day it opens on that day, the only one still hers, which the
 * form sends as an emergency absence (report_absence(), a month at most).
 * `leftOn` is the last day of whoever's leave it is: her own, or the person
 * chosen (null while nobody is). `opensOn` is the first day the form shows
 * when it opens.
 */
export function leaveFormDays(today: string, recording: boolean, leftOn: string | null): FormDays & { opensOn: string } {
  const window = applyWindow(today, recording);
  return {
    opensOn: recording ? today : lastDayTo(leftOn, addDays(today, 1)),
    fromMin: window.from,
    fromMax: lastDayTo(leftOn, window.to),
    toMax: (from) => lastDayTo(leftOn, addDays(from, !recording && from === today ? LONGEST_ABSENCE : LONGEST_LEAVE)),
  };
}

/**
 * Whether her own emergency from today can be followed by leave for the rest:
 * the form tells her "For longer, apply for the rest from tomorrow" only when
 * the 31 days end before her last day, or she has none. On her last day, or
 * when it comes within the 31 days, the emergency already reaches it (#1128).
 */
export function emergencyCanRunLonger(today: string, leftOn: string | null): boolean {
  return leftOn === null || leftOn > addDays(today, LONGEST_ABSENCE);
}
