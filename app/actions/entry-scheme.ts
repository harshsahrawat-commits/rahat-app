"use server";

/**
 * Entry-level admissions set-up (docs/admissions.md, step 13): a session's
 * scheme of seats, criteria with their points and localities, and Delhi's
 * schedule, saved part by part while it is a draft, then published and
 * locked. The school's admin and whoever holds "admit children" set it up
 * (the owner, 5 October 2026); the database holds the same rule and checks
 * every part again (save_entry_scheme, publish_entry_scheme, migration
 * 20261006180000). The checks here come first, so a refusal arrives in plain
 * words.
 *
 * The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { entryLevelCopy } from "@/app/[school]/admissions/entry-level/copy";
import {
  GROUP_KINDS,
  MAX_SEATS,
  STEP_CODES,
  criteriaProblem,
  groupsProblem,
  parseLocalities,
  type CriterionDraft,
  type Fill,
  type SeatGroup,
  type StepDate,
} from "@/lib/admissions/entry-scheme-rules";
import { isValidISODate } from "@/lib/dates";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { isUuid } from "@/lib/school/sessions";
import type { SetupResult } from "@/lib/school/setup-result";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import type { Json } from "@/lib/supabase/database.types";
import { DEFAULT_TERMS } from "@/lib/terms";

const words = entryLevelCopy(DEFAULT_TERMS).errors;

type Gate = { ok: true; actor: StaffActor } | { ok: false; error: string };

/** The admin, or whoever holds "admit children", in the school from the address. */
async function gate(slug: string): Promise<Gate> {
  const g = await staffForAction(slug);
  if (!g.ok) return { ok: false, error: g.refusal === "try_again" ? words.tryAgain : g.refusal === "sign_in" ? words.signIn : words.notAllowed };
  if (!isAdminRole(g.actor.role) && !can(g.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  return g;
}

/** The database's refusals, in words (its hints, migration 20261006180000). */
function refusal(error: { code?: string; hint?: string | null; message?: string }, where: string): SetupResult {
  const byHint: Record<string, string> = {
    entry_scheme_not_allowed: words.notAllowed,
    entry_scheme_published: words.published,
    entry_scheme_changed: words.changed,
    entry_scheme_session_unknown: words.gone,
    entry_class_not_entry_level: words.notEntryLevel,
    entry_criterion_unknown: words.unknown,
    entry_criterion_twice: words.unknown,
    entry_points: words.points,
    entry_bands: words.bands,
    entry_community: words.community,
    entry_locality_twice: words.localityTwice,
    entry_step_unknown: words.step,
    entry_steps_order: words.order,
    entry_scheme_incomplete: words.incomplete,
    entry_group: words.groupFill,
    entry_groups_exceed: words.groupsExceed,
  };
  if (error.hint && byHint[error.hint]) return { ok: false, error: byHint[error.hint]! };
  if (error.code === "42501") return { ok: false, error: words.notAllowed };
  if (error.code === "23503") return { ok: false, error: words.gone };
  console.error(`[entry-scheme] ${where} failed:`, error);
  return { ok: false, error: words.couldntSave };
}

async function save(slug: string, sessionId: string, part: "classes" | "criteria" | "steps", value: Json): Promise<SetupResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;
  const { error } = await actor.supabase.rpc("save_entry_scheme", {
    p_school_id: actor.schoolId,
    p_session_id: sessionId,
    p_part: part,
    p_value: value,
  });
  if (error) return refusal(error, part);
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * The seats each entry Class declares, with how its general seats are filled
 * and its set-aside seats (step 13b); a Class left out takes no new children
 * this session.
 */
export async function saveEntrySeats(
  slug: string,
  sessionId: string,
  rows: { classLevelId: string; seats: number | null; generalFill?: Fill; groups?: SeatGroup[] }[],
): Promise<SetupResult> {
  if (!isUuid(sessionId)) return { ok: false, error: words.gone };
  const value: { class_level_id: string; seats: number; general_fill: Fill; groups: SeatGroup[] }[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!isUuid(r?.classLevelId)) return { ok: false, error: words.gone };
    if (r.seats === null) continue;
    if (!Number.isInteger(r.seats) || r.seats < 1 || r.seats > MAX_SEATS) return { ok: false, error: words.seats };
    const generalFill: Fill = r.generalFill === "lottery" ? "lottery" : "points";
    const groups = (Array.isArray(r.groups) ? r.groups : []).filter((g) => (GROUP_KINDS as readonly string[]).includes(g?.kind));
    const problem = groupsProblem(r.seats, groups);
    if (problem) return { ok: false, error: words[problem] };
    value.push({ class_level_id: r.classLevelId, seats: r.seats, general_fill: generalFill, groups: groups.map((g) => ({ kind: g.kind, seats: g.seats, fill: g.fill })) });
  }
  return save(slug, sessionId, "classes", value as unknown as Json);
}

/** The chosen criteria with their points, and the distance bands with their localities. */
export async function saveEntryCriteria(slug: string, sessionId: string, criteria: CriterionDraft[]): Promise<SetupResult> {
  if (!isUuid(sessionId)) return { ok: false, error: words.gone };
  // Tidied as the database stores them: labels trimmed, localities once each.
  const tidy: CriterionDraft[] = (Array.isArray(criteria) ? criteria : []).map((c) =>
    c.answer === "bands"
      ? { ...c, bands: c.bands.map((b) => ({ label: String(b.label ?? "").trim(), points: b.points, localities: parseLocalities(b.localities.join("\n")) })) }
      : c.answer === "yes" && c.community !== undefined
        ? { ...c, community: c.community.trim() }
        : c,
  );
  const problem = criteriaProblem(tidy);
  if (problem) return { ok: false, error: words[problem] };
  const value = tidy.map((c) =>
    c.answer === "yes"
      ? { kind: c.kind, points: c.points, ...(c.community !== undefined ? { community: c.community } : {}) }
      : c.answer === "choice"
        ? { kind: c.kind, choices: c.choices }
        : { kind: c.kind, bands: c.bands },
  );
  return save(slug, sessionId, "criteria", value as Json);
}

/** The dated steps of the schedule; a step without a date is left out. */
export async function saveEntrySchedule(slug: string, sessionId: string, steps: StepDate[]): Promise<SetupResult> {
  if (!isUuid(sessionId)) return { ok: false, error: words.gone };
  const value: { step: string; starts_on: string; ends_on: string | null }[] = [];
  for (const s of Array.isArray(steps) ? steps : []) {
    if (!STEP_CODES.includes(s?.step)) return { ok: false, error: words.step };
    if (!s.startsOn) continue;
    if (!isValidISODate(s.startsOn) || (s.endsOn && (!isValidISODate(s.endsOn) || s.endsOn < s.startsOn))) return { ok: false, error: words.step };
    value.push({ step: s.step, starts_on: s.startsOn, ends_on: s.endsOn || null });
  }
  return save(slug, sessionId, "steps", value);
}

/** Publishes and locks the scheme the page showed, if nobody has changed it since. */
export async function publishEntryScheme(slug: string, schemeId: string, seen: string): Promise<SetupResult> {
  if (!isUuid(schemeId) || typeof seen !== "string" || !seen) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("publish_entry_scheme", { p_scheme_id: schemeId, p_seen: seen });
  if (error) return refusal(error, "publish");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
