"use server";

/**
 * Cover (docs/timetable.md, "The Substitution page"): a teacher says she can't come,
 * or whoever arranges her cover marks her absent; she, or they, take it back;
 * whoever arranges cover confirms the day's covers in one press and calls one
 * off.
 *
 * Each action re-reads who is asking (staffForAction, which asks Supabase
 * Auth again) and writes through the person's own session to the database's
 * functions (migration 20261115060000): report_absence(), withdraw_absence(),
 * confirm_cover() and cancel_cover(). Those functions hold every rule that may
 * never be broken (whose cover the person arranges, nobody in two places,
 * nobody away covering) and check them again inside the save, so the page
 * only ever proposes. Their refusals are put into words in
 * app/[school]/cover/refusals.ts. The tables keep their own history (who said
 * so, when it was taken back, who confirmed and who called off), so nothing
 * is written to the events ledger.
 *
 * Her own absence follows staff leave (docs/leave.md, "Same-day emergency
 * leave"): once the school offers a kind of leave, today is an emergency,
 * sent with a reason from three and a line of her own words (report_absence()
 * keeps them for whoever approves her leave, migration 20261121090000), and a
 * day ahead is leave, applied for on the Leave page, never an absence (#909).
 * These actions ask first, so the person reads the Cover page's own words;
 * report_absence() insists on the same since 20261216150000 (#1219, #914).
 */

import { revalidatePath } from "next/cache";
import { coverCopy, ABSENCE_REASONS, type AbsenceReason } from "@/app/[school]/cover/copy";
import { ownAbsenceRefusal } from "@/app/[school]/cover/own-absence";
import { refusalWords } from "@/app/[school]/cover/refusals";
import { readLeaveTypeChoices } from "@/app/[school]/leave/read";
import { todayInIndia } from "@/lib/attendance/register";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { DEFAULT_TERMS } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import { isIsoDay as isDay } from "@/lib/timetable/cover-day";
import type { CoverKind } from "@/lib/timetable/suggest";

const E = coverCopy(DEFAULT_TERMS).errors;
const EMERGENCY = coverCopy(DEFAULT_TERMS).cantCome.emergency;

export type CoverResult = { ok: true } | { ok: false; error: string };

async function gate(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: string }> {
  const result = await staffForAction(slug);
  if (result.ok) return result;
  return { ok: false, error: result.refusal === "sign_in" ? E.signIn : result.refusal === "not_staff" ? E.notStaff : E.tryAgain };
}

/** The Cover page, the home page (its card and "Waiting for you") and the bell read these rows. */
function refresh(): void {
  revalidatePath("/[school]", "layout");
}

export type AbsenceInput = {
  /** The teacher who is away: the person themselves, or one whose cover they arrange. */
  staffId: string;
  startsOn: string;
  endsOn: string;
  /** Null for the whole day; otherwise some periods of one day. */
  periodIds: readonly string[] | null;
  reason: string | null;
  /**
   * Her words on what happened, for whoever approves her leave: required for
   * her own emergency today, optional when someone else marks her absent today.
   */
  note?: string | null;
  /** The form's own id for this press, so a second press saves nothing new. */
  key: string;
};

/** An absence saved, with its id (so the Rahat bar's card can take it back), or why not. */
export type AbsenceResult = { ok: true; absenceId: string | null } | { ok: false; error: string };

/** Her words trimmed, or null when there are none. */
function wordsOf(input: Pick<AbsenceInput, "note">): string | null {
  return input.note?.trim() || null;
}

/** What an absence must be before anyone is asked: the days, the periods, the reason, the words and the press's key. */
function absenceProblem(input: Omit<AbsenceInput, "staffId">): string | null {
  if (!isDay(input.startsOn) || !isDay(input.endsOn) || input.endsOn < input.startsOn) return E.pickDays;
  if (input.periodIds !== null) {
    if (input.periodIds.length === 0) return E.pickPeriods;
    if (input.startsOn !== input.endsOn || !input.periodIds.every(isUuid)) return E.periods;
  }
  if (input.reason !== null && !(ABSENCE_REASONS as readonly string[]).includes(input.reason)) return E.stale;
  const words = wordsOf(input);
  if (words !== null && words.length > FIELD_LIMITS.emergencyNote) return E.note;
  if (!isUuid(input.key)) return E.stale;
  return null;
}

/**
 * Her own absence, once the school offers a kind of leave: today is an
 * emergency, with one of its three reasons and her words, and a day ahead is
 * leave (#909). A day already past is the database's to refuse. With no kind
 * of leave offered, Rahat keeps no leave, and an absence is as it was.
 */
async function ownAbsenceProblem(actor: StaffActor, input: Omit<AbsenceInput, "staffId">): Promise<string | null> {
  const today = todayInIndia();
  if (input.startsOn < today) return null;
  let offered: boolean;
  try {
    offered = (await readLeaveTypeChoices(actor.supabase, actor.schoolId)).length > 0;
  } catch (error) {
    console.error("[cover] couldn't read the school's kinds of leave:", error);
    return E.tryAgain;
  }
  // The same rule report_absence() keeps (#1219, #914).
  switch (ownAbsenceRefusal(today, input.startsOn, offered, input.reason, wordsOf(input))) {
    case "ahead_is_leave":
      return E.aheadIsLeave;
    case "emergency_reason":
      return EMERGENCY.pickReason;
    case "emergency_words":
      return EMERGENCY.writeWords;
    case null:
      return null;
  }
}

/** report_absence(), under the person's own sign-in: the absence's id, or the refusal in words. */
async function saveAbsence(actor: StaffActor, staffId: string, input: Omit<AbsenceInput, "staffId">): Promise<AbsenceResult> {
  const { supabase, schoolId } = actor;
  const { data, error } = await supabase.rpc("report_absence", {
    p_school: schoolId,
    p_staff: staffId,
    p_starts: input.startsOn,
    p_ends: input.endsOn,
    p_periods: input.periodIds === null ? null : [...input.periodIds],
    p_reason: input.reason as AbsenceReason | null,
    p_note: wordsOf(input),
    p_key: input.key,
  });
  if (error) {
    if (refusalWords(error, E, "report") === E.tryAgain) console.error("[cover] report_absence failed:", error);
    return { ok: false, error: refusalWords(error, E, "report") };
  }
  refresh();
  return { ok: true, absenceId: typeof data === "string" ? data : null };
}

/** "Can't come", or "Mark absent" by whoever arranges the teacher's cover. */
export async function reportAbsence(slug: string, input: AbsenceInput): Promise<AbsenceResult> {
  if (!isUuid(input.staffId)) return { ok: false, error: E.pickTeacher };
  const problem = absenceProblem(input);
  if (problem) return { ok: false, error: problem };
  const g = await gate(slug);
  if (!g.ok) return g;
  if (input.staffId === g.actor.staffId) {
    const own = await ownAbsenceProblem(g.actor, input);
    if (own) return { ok: false, error: own };
  }
  return saveAbsence(g.actor, input.staffId, input);
}

/**
 * "I can't come" for the person asking, and only them: the Rahat bar's card
 * (lib/agent/changes/cover-run.ts). Who is away is the signed-in person's own
 * staff row, never an id the card carries.
 */
export async function reportMyAbsence(slug: string, input: Omit<AbsenceInput, "staffId">): Promise<AbsenceResult> {
  const problem = absenceProblem(input);
  if (problem) return { ok: false, error: problem };
  const g = await gate(slug);
  if (!g.ok) return g;
  const own = await ownAbsenceProblem(g.actor, input);
  if (own) return { ok: false, error: own };
  return saveAbsence(g.actor, g.actor.staffId, input);
}

/** "Cancel absence": by the teacher at any time (audit F-177), or by whoever arranges her cover. */
export async function withdrawAbsence(slug: string, absenceId: string): Promise<CoverResult> {
  if (!isUuid(absenceId)) return { ok: false, error: E.stale };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("withdraw_absence", { p_absence: absenceId });
  if (error) {
    if (refusalWords(error, E, "withdraw") === E.tryAgain) console.error("[cover] withdraw_absence failed:", error);
    return { ok: false, error: refusalWords(error, E, "withdraw") };
  }
  refresh();
  return { ok: true };
}

export type CoverItem = { lessonId: string; onDate: string; kind: CoverKind; staffId: string };

/** "Confirm all": the day's chosen covers in one call, all or nothing. */
export async function confirmCovers(slug: string, items: readonly CoverItem[]): Promise<CoverResult> {
  if (items.length === 0) return { ok: false, error: coverCopy(DEFAULT_TERMS).confirm.nothing };
  if (
    items.length > 200 ||
    !items.every((i) => isUuid(i.lessonId) && isUuid(i.staffId) && isDay(i.onDate) && (i.kind === "substitute" || i.kind === "supervision"))
  ) {
    return { ok: false, error: E.stale };
  }
  const g = await gate(slug);
  if (!g.ok) return g;
  const { supabase, schoolId } = g.actor;
  const { error } = await supabase.rpc("confirm_cover", {
    p_school: schoolId,
    p_items: items.map((i) => ({ lesson: i.lessonId, on_date: i.onDate, kind: i.kind, staff: i.staffId })),
  });
  if (error) {
    if (refusalWords(error, E, "confirm") === E.tryAgain) console.error("[cover] confirm_cover failed:", error);
    return { ok: false, error: refusalWords(error, E, "confirm") };
  }
  refresh();
  return { ok: true };
}

/** "Call off" one cover whose period has not ended. */
export async function cancelCover(slug: string, coverId: string): Promise<CoverResult> {
  if (!isUuid(coverId)) return { ok: false, error: E.stale };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("cancel_cover", { p_substitution: coverId });
  if (error) {
    if (refusalWords(error, E, "cancel") === E.tryAgain) console.error("[cover] cancel_cover failed:", error);
    return { ok: false, error: refusalWords(error, E, "cancel") };
  }
  refresh();
  return { ok: true };
}
