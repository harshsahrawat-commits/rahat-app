/**
 * The database's refusals of applying for, recording, taking back, deciding,
 * cancelling and ending leave, in the Leave page's own words. Each hint is
 * raised by apply_leave(), withdraw_leave(), decide_leave(), cancel_leave()
 * or leave_back_today() (migration 20261117060000), which hold the rules that
 * may never be broken; refusals.test.ts keeps this list equal to the leave
 * hints that migration raises, but for the two only School set-up's days of
 * one person raise (lib/leave and app/actions/setup-leave.ts word those). A
 * refusal only an out-of-date page could send asks the person to reload.
 * "Shorten leave" (change_leave_last_day(), migration 20261122020000) adds
 * two hints of its own for the day chosen.
 *
 * Same-day emergency leave (migration 20261121090000) added
 * decide_emergency_pay(), whose emergency_ hints are worded here too
 * (EMERGENCY_HINTS); refusals.test.ts keeps that list equal to them. The
 * admin's correction, correct_emergency_pay() (migration 20261209150000),
 * adds three (CORRECTION_HINTS), kept equal to that migration's the same way.
 *
 * Pure: no Supabase, no React.
 */

import type { LeaveCopy } from "./copy";

export const LEAVE_HINTS = [
  "leave_not_staff",
  "leave_not_yours",
  "leave_key",
  "leave_type",
  "leave_when",
  "leave_half",
  "leave_note",
  "leave_after_leaving",
  "leave_overlap",
  "leave_already_away",
  "leave_unknown",
  "leave_decided",
  "leave_reason",
  "leave_started",
  "leave_not_started",
  "leave_sick_day",
  "leave_has_cover",
  "leave_last_day",
  "leave_last_day_past",
  "leave_training",
] as const;

export type LeaveHint = (typeof LEAVE_HINTS)[number];

type DbError = { code?: string; hint?: string; message?: string } | null;

/** Which refusal it was: a hint of the migration's, two saves meeting at one moment, or anything else. */
export function leaveRefusal(error: DbError): LeaveHint | "at_that_moment" | "unknown" {
  if (!error) return "unknown";
  const hint = error.hint ?? "";
  if ((LEAVE_HINTS as readonly string[]).includes(hint)) return hint as LeaveHint;
  if (error.code === "40P01" || error.code === "40001") return "at_that_moment";
  return "unknown";
}

/** What the person was doing when the database refused it. */
export type LeaveStep = "apply" | "record" | "withdraw" | "decide" | "cancel" | "back" | "lastDay";

/** The words for a refusal of that step. */
export function leaveRefusalWords(error: DbError, E: LeaveCopy["errors"], step: LeaveStep): string {
  const kind = leaveRefusal(error);
  switch (kind) {
    case "leave_not_staff":
      return E.notStaff;
    case "leave_not_yours":
      return step === "decide" ? E.notYoursDecide : step === "record" ? E.notYoursRecord : E.notYoursEnd;
    case "leave_when":
      return step === "decide" ? E.whenDecide : step === "record" ? E.whenRecord : step === "back" ? E.over : E.whenApply;
    case "leave_half":
      return E.half;
    case "leave_note":
      return E.note;
    case "leave_reason":
      return E.reason;
    case "leave_type":
      return E.type;
    case "leave_after_leaving":
      return E.afterLeaving;
    case "leave_overlap":
      return step === "apply" ? E.overlapMine : E.overlapTheirs;
    case "leave_already_away":
      return step === "apply" ? E.alreadyAwayMine : E.alreadyAway;
    case "leave_decided":
      return step === "cancel" || step === "back" ? E.notApproved : step === "lastDay" ? E.lastDayNotApproved : E.decided;
    case "leave_started":
      return E.started;
    case "leave_not_started":
      return E.notStarted;
    case "leave_sick_day":
      return E.sickDay;
    case "leave_has_cover":
      return E.hasCover;
    case "leave_last_day":
      return E.lastDay;
    case "leave_last_day_past":
      return E.lastDayPast;
    case "leave_training":
      return step === "decide" ? E.trainingDecide : E.training;
    case "at_that_moment":
      return E.atThatMoment;
    case "leave_key":
    case "leave_unknown":
      return E.stale;
    case "unknown":
      return E.tryAgain;
  }
}

/** The hints decide_emergency_pay() raises (migration 20261121090000). */
export const EMERGENCY_HINTS = ["emergency_unknown", "emergency_not_yours", "emergency_decided", "emergency_when", "emergency_nothing"] as const;

/** The hints of the admin's correction, correct_emergency_pay() (migration 20261209150000). */
export const CORRECTION_HINTS = ["emergency_unknown", "emergency_not_admin", "emergency_undecided", "emergency_no_days"] as const;

/** The words for a refusal of "Paid leave" or "Unpaid leave", or of the admin's "Correct". */
export function emergencyRefusalWords(error: DbError, E: LeaveCopy["errors"]): string {
  if (!error) return E.tryAgain;
  switch (error.hint) {
    case "emergency_not_yours":
      return E.emergencyNotYours;
    case "emergency_decided":
      return E.emergencyDecided;
    case "emergency_when":
      return E.emergencyWhen;
    case "emergency_nothing":
      return E.emergencyNothing;
    case "emergency_not_admin":
      return E.emergencyNotAdmin;
    case "emergency_undecided":
      return E.emergencyUndecided;
    case "emergency_no_days":
      return E.emergencyNoDays;
    case "emergency_unknown":
      return E.stale;
  }
  if (error.code === "40P01" || error.code === "40001") return E.atThatMoment;
  return E.tryAgain;
}
