/**
 * The database's refusals of the admin's Apply on the plan for a leaver's
 * classes (apply_notice_plan(), migration 20261201120000, and the timetable
 * guards it runs every check of), in plain words for the admin's page
 * ("After Mrs Gupta leaves", L12 of docs/leaving-plan.md).
 * notice-plan-refusals.test.ts keeps NOTICE_PLAN_HINTS equal to the hints
 * that migration raises.
 *
 * Pure: no Supabase, no React.
 */

/** The hints apply_notice_plan() raises itself. */
export const NOTICE_PLAN_HINTS = [
  "notice_plan_unknown",
  "notice_plan_not_admin",
  "notice_plan_no_last_day",
  "notice_plan_items",
  "notice_plan_applied_already",
  "notice_plan_colleague",
  "notice_plan_colleague_leaving",
  "notice_plan_move_not_theirs",
  "notice_plan_move_not_begun",
  "notice_plan_not_hers",
] as const;

export const NOTICE_PLAN_WORDS = {
  notAdmin: "Only the school's admin hands over a leaving teacher's classes.",
  noLastDay: "Save her last day first: the classes are handed over from the day after it.",
  changed: "The timetable has changed since this page opened. Reload the page to see the plan as it stands.",
  applied: "Some of this was handed over already. Reload the page to see what is left.",
  // The database refuses the admin, someone leaving and someone not on the staff with one hint, so the words name the first two (#1185).
  colleague: "The admin can't take classes, and nor can someone who is leaving. Choose another colleague on the school's staff.",
  swap: "That swap no longer fits the timetable. Reload the page to see the plan as it stands.",
  busy: "The colleague already teaches another class in one of those periods. Approve the swap Rahat suggests, or choose someone else.",
  // "Give her the rest" moves no lesson in return, so there is no swap to approve (#1181).
  restBusy: "The colleague already teaches another class in one of those periods. Choose someone else.",
  room: "The room or the Section is already taken in one of those periods.",
  cover: "A substitution is arranged for one of these lessons. Call it off on the Substitution page first.",
  classTeacher: "The Section already has a Class teacher from that day.",
  signIn: "Sign in again to hand over these classes.",
  nothing: "There is nothing here to hand over.",
  tryAgain: "Rahat could not hand this over just now. Please try again.",
} as const;

type DbError = { code?: string; hint?: string; message?: string } | null;

/** The refusal in words, or "try again" for one nothing here expects. "rest" is Give her the rest, which offers no swap to approve. */
export function noticePlanRefusal(error: DbError, action: "apply" | "rest" = "apply"): string {
  const W = NOTICE_PLAN_WORDS;
  switch (error?.hint) {
    case "notice_plan_not_admin":
      return W.notAdmin;
    case "notice_plan_no_last_day":
      return W.noLastDay;
    case "notice_plan_unknown":
    case "notice_plan_items":
    case "notice_plan_not_hers":
    case "lesson_group_closed":
    case "lesson_outside_session":
    case "group_closed":
      return W.changed;
    case "notice_plan_applied_already":
      return W.applied;
    case "notice_plan_colleague":
    case "notice_plan_colleague_leaving":
    case "lesson_teacher_admin":
    case "lesson_teacher_left":
      return W.colleague;
    case "notice_plan_move_not_theirs":
    case "notice_plan_move_not_begun":
      return W.swap;
    case "lesson_teacher_busy":
      return action === "rest" ? W.restBusy : W.busy;
    case "lesson_room_busy":
    case "lesson_section_busy":
      return W.room;
    case "lesson_has_cover":
      return W.cover;
    case "class_teacher_taken":
      return W.classTeacher;
    default:
      return W.tryAgain;
  }
}
