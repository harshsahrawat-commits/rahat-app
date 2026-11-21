/**
 * The database's refusals of Apply on the plan for a long leave, in the plan
 * page's own words. Each hint is raised by apply_long_leave_plan() (migration
 * 20261121150000), or by a guard it runs every check of: lessons_guard() and
 * responsibility_assignments_guard(). plan-refusals.test.ts keeps PLAN_HINTS
 * equal to the plan hints that migration raises. A refusal only an
 * out-of-date page could send asks the person to reload.
 *
 * Pure: no Supabase, no React.
 */

import type { LeaveCopy } from "./copy";

/** The hints apply_long_leave_plan() raises itself. */
export const PLAN_HINTS = [
  "plan_unknown",
  "plan_own",
  "plan_not_yours",
  "plan_not_long",
  "plan_leave_over",
  "plan_items",
  "plan_applied_already",
  "plan_colleague",
  "plan_colleague_leaving",
  "plan_not_hers",
  "plan_post_starts",
] as const;

type DbError = { code?: string; hint?: string; message?: string } | null;

/** The refusal in words, or the copy's "try again" for one nothing here expects. */
export function planRefusalWords(error: DbError, e: LeaveCopy["errors"]): string {
  switch (error?.hint) {
    case "plan_unknown":
    case "plan_own":
    case "plan_not_yours":
      return e.planNotYours;
    case "plan_not_long":
      return e.planNotLong;
    case "plan_leave_over":
      return e.planOver;
    case "plan_items":
      return e.planChanged;
    case "plan_applied_already":
      return e.planApplied;
    case "plan_colleague":
    case "plan_colleague_leaving":
    case "lesson_teacher_left":
    case "lesson_teacher_admin":
      return e.planColleague;
    case "plan_not_hers":
    case "lesson_group_closed":
    case "lesson_outside_session":
      return e.planTimetable;
    case "plan_post_starts":
      return e.planPostStarts;
    case "lesson_teacher_busy":
      return e.planBusy;
    case "lesson_room_busy":
    case "lesson_section_busy":
      return e.planRoom;
    case "lesson_has_cover":
      return e.planCoverAfter;
    case "class_teacher_taken":
      return e.planClassTeacher;
    default:
      return e.tryAgain;
  }
}
