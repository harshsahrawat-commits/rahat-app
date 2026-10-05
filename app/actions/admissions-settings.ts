"use server";

/**
 * Admissions settings (docs/admissions.md, step 2): which session takes
 * applications, each Class's switch, seats, streams and age rule. The owner
 * decided on 5 October 2026 that the school's admin and whoever holds "admit
 * children" (pupils.admit, the office by default) both set this up; the
 * database holds the same rule (migration 20261005140000), and the checks
 * here come first so a refusal arrives in plain words.
 *
 * The school comes from the address (#34). A read that fails while checking
 * answers "Couldn't reach Rahat just now" (#142).
 */

import { revalidatePath } from "next/cache";
import { admissionsSettingsCopy } from "@/app/[school]/admissions/settings/copy";
import { DELHI_ENTRY_AGES_2026, toMonths } from "@/lib/admissions/settings";
import { isValidISODate } from "@/lib/dates";
import { recordEvent } from "@/lib/events";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import type { Json } from "@/lib/supabase/database.types";
import { DEFAULT_TERMS } from "@/lib/terms";

const words = admissionsSettingsCopy(DEFAULT_TERMS).errors;

export type AdmissionsField = "note" | "seats" | "streams" | "ageFrom" | "ageUnder" | "referenceDate" | "relaxation" | "delhi";
export type AdmissionsResult = { ok: true } | { ok: false; error: string; field?: AdmissionsField };

type Gate = { ok: true; actor: StaffActor } | { ok: false; error: string };

/** The admin, or whoever holds "admit children", in the school from the address. */
async function gate(slug: string): Promise<Gate> {
  const g = await staffForAction(slug);
  if (!g.ok) return { ok: false, error: g.refusal === "try_again" ? words.tryAgain : g.refusal === "sign_in" ? words.signIn : words.notAllowed };
  if (!isAdminRole(g.actor.role) && !can(g.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  return g;
}

function refusal(error: { code?: string; hint?: string | null; message?: string }, where: string): AdmissionsResult {
  if (error.hint === "admission_setting_moves" || error.code === "23503") return { ok: false, error: words.gone };
  if (error.code === "42501") return { ok: false, error: words.notAllowed };
  console.error(`[admissions-settings] ${where} failed:`, error);
  return { ok: false, error: words.couldntSave };
}

async function done(actor: StaffActor, sessionId: string, what: string, payload: { [key: string]: Json }): Promise<AdmissionsResult> {
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "admission_settings",
    entityId: sessionId,
    action: `admission_settings.${what}`,
    payload,
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Whether the session takes applications, and the note for parents. */
export async function saveSessionSettings(
  slug: string,
  sessionId: string,
  input: { taking: boolean; note: string },
): Promise<AdmissionsResult> {
  if (!isUuid(sessionId)) return { ok: false, error: words.gone };
  const note = input.note.trim().replace(/\s+/g, " ");
  if (note.length > 300) return { ok: false, error: words.noteTooLong, field: "note" };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;
  const { error } = await actor.supabase
    .from("admission_session_settings")
    .upsert(
      { school_id: actor.schoolId, session_id: sessionId, taking_applications: input.taking, note_for_parents: note || null },
      { onConflict: "school_id,session_id" },
    );
  if (error) return refusal(error, "session settings");
  return done(actor, sessionId, "session_saved", { taking_applications: input.taking });
}

/** A Class's choices for a session: offered, waiting list only, transfer only, new seats, streams. */
export async function saveClassSettings(
  slug: string,
  sessionId: string,
  classLevelId: string,
  input: { offered: boolean; waitingListOnly: boolean; transferOnly: boolean; seatsOffered: string; streams: string },
): Promise<AdmissionsResult> {
  if (!isUuid(sessionId) || !isUuid(classLevelId)) return { ok: false, error: words.gone };
  const seatsText = input.seatsOffered.trim();
  const seats = seatsText === "" ? null : Number(seatsText);
  if (seats !== null && (!Number.isInteger(seats) || seats < 0 || seats > 999)) return { ok: false, error: words.seats, field: "seats" };
  const streams = input.streams
    .split(",")
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  if (streams.length > 8 || streams.some((s) => s.length > 40) || new Set(streams).size !== streams.length) {
    return { ok: false, error: words.streams, field: "streams" };
  }
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;
  const { error } = await actor.supabase.from("admission_class_settings").upsert(
    {
      school_id: actor.schoolId,
      session_id: sessionId,
      class_level_id: classLevelId,
      offered: input.offered,
      waiting_list_only: input.waitingListOnly,
      transfer_only: input.transferOnly,
      seats_offered: seats,
      streams: streams.length > 0 ? streams : null,
    },
    { onConflict: "session_id,class_level_id" },
  );
  if (error) return refusal(error, "class settings");
  return done(actor, sessionId, "class_saved", {
    class_level_id: classLevelId,
    offered: input.offered,
    waiting_list_only: input.waitingListOnly,
    seats_offered: seats,
  });
}

/** A Class's age rule for a session, in years and months as typed. */
export async function saveAgeRule(
  slug: string,
  sessionId: string,
  classLevelId: string,
  input: { fromYears: string; fromMonths: string; underYears: string; underMonths: string; referenceDate: string; relaxationDays: string },
): Promise<AdmissionsResult> {
  if (!isUuid(sessionId) || !isUuid(classLevelId)) return { ok: false, error: words.gone };
  const min = toMonths(input.fromYears, input.fromMonths);
  if (min === null) return { ok: false, error: words.age, field: "ageFrom" };
  const underGiven = input.underYears.trim() !== "" || input.underMonths.trim() !== "";
  const max = underGiven ? toMonths(input.underYears, input.underMonths) : null;
  if (underGiven && max === null) return { ok: false, error: words.age, field: "ageUnder" };
  if (max !== null && max <= min) return { ok: false, error: words.ageOrder, field: "ageUnder" };
  if (!isValidISODate(input.referenceDate)) return { ok: false, error: words.referenceDate, field: "referenceDate" };
  const relaxText = input.relaxationDays.trim();
  const relax = relaxText === "" ? 0 : Number(relaxText);
  if (!Number.isInteger(relax) || relax < 0 || relax > 366) return { ok: false, error: words.relaxation, field: "relaxation" };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;
  const { error } = await actor.supabase.from("admission_age_rules").upsert(
    {
      school_id: actor.schoolId,
      session_id: sessionId,
      class_level_id: classLevelId,
      reference_date: input.referenceDate,
      min_months: min,
      max_months: max,
      relaxation_days: relax,
    },
    { onConflict: "session_id,class_level_id" },
  );
  if (error) return refusal(error, "age rule");
  return done(actor, sessionId, "age_rule_saved", { class_level_id: classLevelId, min_months: min, max_months: max });
}

/** Removes a Class's age rule for a session. */
export async function removeAgeRule(slug: string, sessionId: string, classLevelId: string): Promise<AdmissionsResult> {
  if (!isUuid(sessionId) || !isUuid(classLevelId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;
  const { error } = await actor.supabase
    .from("admission_age_rules")
    .delete()
    .eq("school_id", actor.schoolId)
    .eq("session_id", sessionId)
    .eq("class_level_id", classLevelId);
  if (error) return refusal(error, "remove age rule");
  return done(actor, sessionId, "age_rule_removed", { class_level_id: classLevelId });
}

/**
 * Fills in Delhi's 2026-27 entry-level ages (DELHI_ENTRY_AGES_2026) for the
 * Classes the school says are its Nursery, KG and Class I, counted on the
 * given day.
 */
export async function fillDelhiAges(
  slug: string,
  sessionId: string,
  input: { nurseryId: string; kgId: string; classOneId: string; referenceDate: string },
): Promise<AdmissionsResult> {
  if (!isUuid(sessionId)) return { ok: false, error: words.gone };
  const picks = (
    [
      [input.nurseryId, DELHI_ENTRY_AGES_2026.nursery],
      [input.kgId, DELHI_ENTRY_AGES_2026.kg],
      [input.classOneId, DELHI_ENTRY_AGES_2026.classOne],
    ] as const
  ).filter(([id]) => id !== "");
  if (picks.length === 0) return { ok: false, error: words.delhiPick, field: "delhi" };
  if (picks.some(([id]) => !isUuid(id))) return { ok: false, error: words.gone, field: "delhi" };
  if (new Set(picks.map(([id]) => id)).size !== picks.length) return { ok: false, error: words.delhiSame, field: "delhi" };
  if (!isValidISODate(input.referenceDate)) return { ok: false, error: words.referenceDate, field: "delhi" };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;
  const { error } = await actor.supabase.from("admission_age_rules").upsert(
    picks.map(([id, age]) => ({
      school_id: actor.schoolId,
      session_id: sessionId,
      class_level_id: id,
      reference_date: input.referenceDate,
      min_months: age.minMonths,
      max_months: age.maxMonths,
      relaxation_days: DELHI_ENTRY_AGES_2026.relaxationDays,
    })),
    { onConflict: "session_id,class_level_id" },
  );
  if (error) return refusal(error, "Delhi ages");
  return done(actor, sessionId, "delhi_ages_filled", { class_level_ids: picks.map(([id]) => id) });
}
