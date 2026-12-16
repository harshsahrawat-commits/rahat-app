/**
 * The database's refusals of an absence or a cover, in the Cover page's own
 * words. Each hint is raised by report_absence(), withdraw_absence(),
 * confirm_cover() or cancel_cover() (migration 20261115060000), which hold
 * the rules that may never be broken; refusals.test.ts keeps this list equal
 * to the hints that migration raises. A refusal that only an out-of-date page
 * could send (a lesson or cover no longer there, a kind or reason the form
 * never offers) asks the person to reload.
 *
 * Staff leave (migration 20261117060000) replaced withdraw_absence(): taking
 * back an absence an approved leave made ends the leave, so only she or
 * whoever approves her leave may, through leave_end_check(), and its leave
 * hints are worded here too, in the Leave page's words (LEAVE_END_HINTS).
 *
 * Same-day emergency leave (migration 20261121090000) gave report_absence()
 * the person's own words, at most 300 characters (absence_note).
 *
 * Since 20261216110000 report_absence() refuses her own day ahead while the
 * school offers a kind of leave (absence_ahead_is_leave, #1219): only a page
 * opened before the school's first kind of leave still sends one.
 *
 * Since 20261216150000 it refuses her own absence today without one of the
 * three emergency reasons (absence_emergency_reason) or without her words
 * (absence_emergency_words, #914), in the Can't come form's own words.
 *
 * Since 20261209120000 confirm_cover() refuses the principal while the
 * school's setting says never (cover_staff_principal, #1238): only a page
 * opened before the setting was switched off still offers her.
 *
 * Pure: no Supabase, no React.
 */

import type { CoverCopy } from "./copy";

export const COVER_HINTS = [
  "absence_not_staff",
  "absence_not_yours",
  "absence_when",
  "absence_ahead_is_leave",
  "absence_emergency_reason",
  "absence_emergency_words",
  "absence_after_leaving",
  "absence_periods",
  "absence_reason",
  "absence_note",
  "absence_already",
  "absence_unknown",
  "absence_has_cover",
  "cover_not_staff",
  "cover_items",
  "cover_lesson_unknown",
  "cover_not_yours",
  "cover_when",
  "cover_lesson_not_that_day",
  "cover_past",
  "cover_teacher_present",
  "cover_kind",
  "cover_staff_unknown",
  "cover_staff_left",
  "cover_staff_away",
  "cover_staff_busy",
  "cover_staff_principal",
  "cover_unknown",
] as const;

/**
 * The leave hints withdraw_absence() raises for an absence an approved leave
 * made (leave_end_check()); refusals.test.ts keeps this list equal to them.
 */
export const LEAVE_END_HINTS = ["leave_not_yours", "leave_sick_day", "leave_has_cover"] as const;

export type CoverHint = (typeof COVER_HINTS)[number] | (typeof LEAVE_END_HINTS)[number];

/**
 * The hints of its own answer_recheck() raises (migration 20261121150000),
 * beside the cover hints it shares (cover_not_yours, cover_past) and those
 * confirm_cover() raises when a cover is put back; refusals.test.ts keeps
 * this list equal to them.
 */
export const RECHECK_HINTS = ["recheck_unknown", "recheck_choice", "recheck_closed"] as const;

type DbError = { code?: string; hint?: string; message?: string } | null;

/** Which refusal it was: a hint of the migration's, two saves meeting at one moment, or anything else. */
export function coverRefusal(error: DbError): CoverHint | "at_that_moment" | "unknown" {
  if (!error) return "unknown";
  const hint = error.hint ?? "";
  if ((COVER_HINTS as readonly string[]).includes(hint) || (LEAVE_END_HINTS as readonly string[]).includes(hint)) return hint as CoverHint;
  // Two saves for the same people waited for each other and Postgres gave up
  // on one: pressing again works.
  if (error.code === "40P01" || error.code === "40001") return "at_that_moment";
  return "unknown";
}

/** What the person was doing when the database refused it. */
export type CoverStep = "report" | "withdraw" | "confirm" | "cancel";

/** The words for a refusal of that step. */
export function refusalWords(error: DbError, E: CoverCopy["errors"], step: CoverStep): string {
  const kind = coverRefusal(error);
  switch (kind) {
    case "absence_not_staff":
    case "cover_not_staff":
      return E.notStaff;
    case "absence_not_yours":
      return E.notYoursAbsence;
    case "absence_when":
      return step === "withdraw" ? E.absenceOver : E.when;
    case "absence_ahead_is_leave":
      return E.aheadIsLeave;
    case "absence_emergency_reason":
      return E.emergencyReason;
    case "absence_emergency_words":
      return E.emergencyWords;
    case "absence_after_leaving":
      return E.afterLeaving;
    case "absence_periods":
      return E.periods;
    case "absence_already":
      return E.already;
    case "absence_note":
      return E.note;
    case "absence_has_cover":
      return E.hasCover;
    case "cover_not_yours":
      return E.notYoursCover;
    case "cover_when":
      return E.coverWhen;
    case "cover_past":
      return step === "confirm" ? E.pastChosen : E.past;
    case "cover_teacher_present":
      return E.teacherPresent;
    case "cover_staff_unknown":
      return E.staffUnknown;
    case "cover_staff_left":
      return E.staffLeft;
    case "cover_staff_away":
      return E.staffAway;
    case "cover_staff_busy":
      return E.staffBusy;
    case "cover_staff_principal":
      return E.staffPrincipal;
    case "leave_not_yours":
      return E.leaveNotYours;
    case "leave_sick_day":
      return E.leaveSickDay;
    case "leave_has_cover":
      return E.leaveHasCover;
    case "at_that_moment":
      return E.atThatMoment;
    case "absence_reason":
    case "absence_unknown":
    case "cover_items":
    case "cover_lesson_unknown":
    case "cover_lesson_not_that_day":
    case "cover_kind":
    case "cover_unknown":
      return E.stale;
    case "unknown":
      return E.tryAgain;
  }
}

/**
 * The words for a refusal of an answer to a card Rahat raised
 * (app/actions/recheck.ts): its own hints, then the cover hints answered as
 * calling a cover off answers them ("That period is already over.").
 */
export function recheckRefusalWords(error: DbError, E: CoverCopy["errors"], closed: string): string {
  const hint = error?.hint ?? "";
  if (hint === "recheck_closed") return closed;
  if ((RECHECK_HINTS as readonly string[]).includes(hint)) return E.stale;
  return refusalWords(error, E, "cancel");
}
