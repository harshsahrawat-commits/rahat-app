"use server";

/**
 * Cover (docs/timetable.md, "The Cover page"): a teacher says she can't come,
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
 */

import { revalidatePath } from "next/cache";
import { coverCopy, ABSENCE_REASONS, type AbsenceReason } from "@/app/[school]/cover/copy";
import { refusalWords } from "@/app/[school]/cover/refusals";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { DEFAULT_TERMS } from "@/lib/terms";
import type { CoverKind } from "@/lib/timetable/suggest";

const E = coverCopy(DEFAULT_TERMS).errors;

export type CoverResult = { ok: true } | { ok: false; error: string };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function isDay(value: unknown): value is string {
  return typeof value === "string" && ISO_DAY.test(value) && !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime());
}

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
  /** The form's own id for this press, so a second press saves nothing new. */
  key: string;
};

/** "I can't come today", or "Mark absent" by whoever arranges the teacher's cover. */
export async function reportAbsence(slug: string, input: AbsenceInput): Promise<CoverResult> {
  if (!isUuid(input.staffId)) return { ok: false, error: E.pickTeacher };
  if (!isDay(input.startsOn) || !isDay(input.endsOn) || input.endsOn < input.startsOn) return { ok: false, error: E.pickDays };
  if (input.periodIds !== null) {
    if (input.periodIds.length === 0) return { ok: false, error: E.pickPeriods };
    if (input.startsOn !== input.endsOn || !input.periodIds.every(isUuid)) return { ok: false, error: E.periods };
  }
  if (input.reason !== null && !(ABSENCE_REASONS as readonly string[]).includes(input.reason)) return { ok: false, error: E.stale };
  if (!isUuid(input.key)) return { ok: false, error: E.stale };

  const g = await gate(slug);
  if (!g.ok) return g;
  const { supabase, schoolId } = g.actor;
  const { error } = await supabase.rpc("report_absence", {
    p_school: schoolId,
    p_staff: input.staffId,
    p_starts: input.startsOn,
    p_ends: input.endsOn,
    p_periods: input.periodIds === null ? null : [...input.periodIds],
    p_reason: input.reason as AbsenceReason | null,
    p_key: input.key,
  });
  if (error) {
    if (refusalWords(error, E, "report") === E.tryAgain) console.error("[cover] report_absence failed:", error);
    return { ok: false, error: refusalWords(error, E, "report") };
  }
  refresh();
  return { ok: true };
}

/** "I can come after all" by the teacher, or "Back after all" by whoever arranges her cover. */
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
