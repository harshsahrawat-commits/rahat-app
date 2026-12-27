/**
 * Whether a member of staff has started at the school on a day (#1580).
 *
 * A school adds a colleague before their first day. Until that day they sign
 * in and see the school's calendar, timetable and staff list, but no child,
 * and no work waits on them: they are not asked to sign a document, do not
 * approve anyone's leave and are not shown the school's children (Harsh, 22
 * December 2026). The admin account counts from the day it is set up, and an
 * account with no joining day set counts as every existing account does.
 *
 * The database asks the same question in staff_has_joined(),
 * signing_staff_today() and leave_approvers() (migration 20261225020000).
 * The screens that repeat it ask it here: the signer list in Documents, who
 * approves leave on School set-up › Leave, and the Students page's line for
 * someone whose first day is still to come. supabase/rls.integration.test.ts
 * compares each with the database on a real Postgres.
 */

import { isAdminRole } from "@/lib/roles";

export type JoiningDay = { role: string; joined_on: string | null };

/** True from the person's joining day on; the admin account and an account with no joining day always. */
export function hasJoined(person: JoiningDay, day: string): boolean {
  return isAdminRole(person.role) || person.joined_on === null || person.joined_on <= day;
}

/** The person's first day while it is still to come, or null once they have joined. */
export function firstDayAhead(person: JoiningDay, day: string): string | null {
  return hasJoined(person, day) ? null : person.joined_on;
}
