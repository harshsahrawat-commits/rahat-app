/**
 * When a member of staff's days on "Your time at the school" are over (the
 * leaving plan, Part 9): the day after their last day plus the school's
 * leaver_access_days. The database decides the same thing for the person
 * themself (my_leaving_days(), migration 20261202230000); this works it out
 * for the accounts office or the admin, who save a payslip or issue a letter
 * about someone else, so Rahat knows to email it to them (L13). A test on a
 * real database compares the two (supabase/rls.integration.test.ts).
 *
 * Kept apart from the email itself so that test can load it alone.
 */

import { addDays } from "@/lib/calendar/days";

/**
 * Whether today is after the person's days in Rahat: with Mr Khan's last day
 * Monday 16 November and two days, from Thursday 19 November. Never for
 * someone with no last day.
 */
export function daysOver(leftOn: string | null, accessDays: number, today: string): boolean {
  if (!leftOn) return false;
  return addDays(leftOn, Math.max(0, Math.trunc(accessDays))) < today;
}

/**
 * The last day a child's family still reads him and his Documents: his
 * recorded last day plus the school's family_leaver_access_days (90 unless it
 * chose another number), as family_window_open() and
 * parent_children_display()'s reads_until decide it (migration
 * 20261223140000, #1187). With Aarav's last day Tuesday 15 December 2026 and
 * Sunrise School's 30 days, Thursday 14 January 2027. The child's page tells
 * the office this day, so it never says the family still has the transfer
 * package after their days are over (#1572 review); daysOver() with the same
 * two numbers says whether that day has passed. A test on a real database
 * compares this with the database's answer.
 */
export function familyReadsUntil(lastDay: string, familyDays: number): string {
  return addDays(lastDay, Math.max(0, Math.trunc(familyDays)));
}
