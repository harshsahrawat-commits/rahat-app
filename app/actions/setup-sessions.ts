"use server";

/**
 * School set-up: academic sessions and their terms (docs/school-architecture.md,
 * parts 3 and 10). The admin names a session, gives it the school's own dates,
 * chooses which one is current, and adds its terms.
 *
 * Every action re-checks who is asking (gateAdmin: signed in, and the admin of
 * the school in the address), then writes through the admin's own Supabase
 * session, so row-level security and the migration's triggers still decide
 * (20260922180000). The checks here come first only so a refusal can name
 * what it clashes with ("These dates overlap 2025-26"); the database checks
 * the same rules again and has the last word.
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { sessionCopy } from "@/app/[school]/admin/session/copy";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import { rangeInWords, rangesOverlap } from "@/lib/school/dates";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupResult } from "@/lib/school/setup-result";
import { checkRange, cleanName, sameName } from "@/lib/school/validate";
import { readSchoolSettings } from "@/lib/settings/read";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

export type SessionInput = { name: string; startsOn: string; endsOn: string };

type Row = { id: string; name: string; starts_on: string; ends_on: string };

/** The words, in the school's own terms where a refusal needs them. */
async function wordsFor(actor: AdminActor) {
  try {
    return sessionCopy(termsFor(await readSchoolSettings(actor.supabase, actor.schoolId)));
  } catch {
    return sessionCopy(DEFAULT_TERMS);
  }
}

const copy = sessionCopy(DEFAULT_TERMS);

function failed(where: string, error: unknown): SetupResult {
  console.error(`[setup-sessions] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

type Refusal = Extract<SetupResult, { ok: false }>;

function checkSessionInput(input: SessionInput): { ok: true; name: string } | Refusal {
  const name = cleanName(input.name);
  if (!name) return { ok: false, error: copy.errors.nameRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.sessionName)) return { ok: false, error: copy.errors.nameTooLong, field: "name" };
  const range = checkRange(input.startsOn, input.endsOn, { allowSameDay: false });
  if (!range.ok) {
    return {
      ok: false,
      field: "dates",
      error:
        range.reason === "missing"
          ? copy.errors.datesRequired
          : range.reason === "not_a_date"
            ? copy.errors.notADate
            : copy.errors.endsBeforeStarts,
    };
  }
  return { ok: true, name };
}

/** A clash with another of the school's sessions, in words, or null. */
async function sessionClash(
  actor: AdminActor,
  name: string,
  input: SessionInput,
  exceptId: string | null,
): Promise<Refusal | null | "failed"> {
  const { data, error } = await actor.supabase
    .from("academic_sessions")
    .select("id, name, starts_on, ends_on")
    .eq("school_id", actor.schoolId);
  if (error) return "failed";
  const others = ((data ?? []) as Row[]).filter((s) => s.id !== exceptId);
  const twin = others.find((s) => sameName(s.name, name));
  if (twin) return { ok: false, error: copy.errors.duplicate(twin.name), field: "name" };
  const overlap = others.find((s) =>
    rangesOverlap({ startsOn: s.starts_on, endsOn: s.ends_on }, { startsOn: input.startsOn, endsOn: input.endsOn }),
  );
  if (overlap) {
    return {
      ok: false,
      error: copy.errors.overlap(overlap.name, rangeInWords(overlap.starts_on, overlap.ends_on)),
      field: "dates",
    };
  }
  return null;
}

/** The database's refusal of a session change, in words. */
function sessionRefusal(error: { code?: string; message?: string; hint?: string }, name: string): SetupResult {
  switch (setupErrorKind(error)) {
    case "duplicate":
      return { ok: false, error: copy.errors.duplicate(name), field: "name" };
    case "session_overlap":
      return { ok: false, error: copy.errors.overlapUnknown, field: "dates" };
    case "session_would_strand_term":
      return { ok: false, error: copy.errors.strandsTerm, field: "dates" };
    case "session_would_strand_records":
      return { ok: false, error: copy.errors.strandsRecords, field: "dates" };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    case "invalid":
      return { ok: false, error: copy.errors.endsBeforeStarts, field: "dates" };
    default:
      return failed("session write", error);
  }
}

export async function addSession(slug: string, input: SessionInput): Promise<SetupResult> {
  const checked = checkSessionInput(input);
  if (!checked.ok) return checked;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const clash = await sessionClash(actor, checked.name, input, null);
  if (clash === "failed") return failed("session read", "read failed");
  if (clash) return clash;

  const { data, error } = await actor.supabase
    .from("academic_sessions")
    .insert({ school_id: actor.schoolId, name: checked.name, starts_on: input.startsOn, ends_on: input.endsOn })
    .select("id")
    .single();
  if (error || !data) return error ? sessionRefusal(error, checked.name) : failed("session insert", "no row");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "academic_session",
    entityId: data.id,
    action: "academic_session.created",
    payload: { name: checked.name, starts_on: input.startsOn, ends_on: input.endsOn },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data.id };
}

export async function updateSession(slug: string, sessionId: string, input: SessionInput): Promise<SetupResult> {
  const checked = checkSessionInput(input);
  if (!checked.ok) return checked;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const clash = await sessionClash(actor, checked.name, input, sessionId);
  if (clash === "failed") return failed("session read", "read failed");
  if (clash) return clash;

  // A term that would fall outside the new dates: say which, before the
  // database refuses it.
  const terms = await actor.supabase
    .from("session_terms")
    .select("name, starts_on, ends_on")
    .eq("school_id", actor.schoolId)
    .eq("session_id", sessionId);
  if (terms.error) return failed("term read", terms.error);
  if ((terms.data ?? []).some((t) => t.starts_on < input.startsOn || t.ends_on > input.endsOn)) {
    return { ok: false, error: copy.errors.strandsTerm, field: "dates" };
  }

  const { data, error } = await actor.supabase
    .from("academic_sessions")
    .update({ name: checked.name, starts_on: input.startsOn, ends_on: input.endsOn })
    .eq("id", sessionId)
    .eq("school_id", actor.schoolId)
    .select("id");
  if (error) return sessionRefusal(error, checked.name);
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "academic_session",
    entityId: sessionId,
    action: "academic_session.updated",
    payload: { name: checked.name, starts_on: input.startsOn, ends_on: input.endsOn },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: sessionId };
}

export async function makeSessionCurrent(slug: string, sessionId: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { data, error } = await actor.supabase
    .from("schools")
    .update({ current_session_id: sessionId })
    .eq("id", actor.schoolId)
    .select("id");
  if (error) {
    const kind = setupErrorKind(error);
    if (kind === "in_use") return { ok: false, error: copy.errors.gone };
    if (kind === "not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    return failed("make current", error);
  }
  if (!data || data.length === 0) return { ok: false, error: ADMIN_COPY.refusals.notAdmin };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "academic_session",
    entityId: sessionId,
    action: "academic_session.made_current",
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: sessionId };
}

export async function removeSession(slug: string, sessionId: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const school = await actor.supabase.from("schools").select("current_session_id").eq("id", actor.schoolId).maybeSingle();
  if (school.error) return failed("school read", school.error);
  if (school.data?.current_session_id === sessionId) return { ok: false, error: copy.errors.removeCurrent };

  const { data, error } = await actor.supabase
    .from("academic_sessions")
    .delete()
    .eq("id", sessionId)
    .eq("school_id", actor.schoolId)
    .select("id, name");
  if (error) {
    const kind = setupErrorKind(error);
    if (kind === "in_use") {
      // Its Sections hold it, or parents' applications do (docs/admissions.md,
      // step 3), or, in a race, it became current.
      const words = await wordsFor(actor);
      return {
        ok: false,
        error: error.message?.includes("schools_current_session_fkey")
          ? words.errors.removeCurrent
          : error.message?.includes("admission_applications")
            ? words.errors.removeHasApplications
            : words.errors.removeHasSections,
      };
    }
    if (kind === "not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    return failed("session delete", error);
  }
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "academic_session",
    entityId: sessionId,
    action: "academic_session.removed",
    payload: { name: data[0].name },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

// ─── terms ───────────────────────────────────────────────────────────────────

function checkTermInput(input: SessionInput): { ok: true; name: string } | Refusal {
  const name = cleanName(input.name);
  if (!name) return { ok: false, error: copy.errors.termNameRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.termName)) return { ok: false, error: copy.errors.nameTooLong, field: "name" };
  const range = checkRange(input.startsOn, input.endsOn, { allowSameDay: true });
  if (!range.ok) {
    return {
      ok: false,
      field: "dates",
      error:
        range.reason === "missing"
          ? copy.errors.datesRequired
          : range.reason === "not_a_date"
            ? copy.errors.notADate
            : copy.errors.termEndsBeforeStarts,
    };
  }
  return { ok: true, name };
}

/** A clash with the session's dates or its other terms, in words, or null. */
async function termClash(
  actor: AdminActor,
  sessionId: string,
  name: string,
  input: SessionInput,
  exceptId: string | null,
): Promise<Refusal | null | "failed" | "gone"> {
  const session = await actor.supabase
    .from("academic_sessions")
    .select("id, starts_on, ends_on")
    .eq("id", sessionId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (session.error) return "failed";
  if (!session.data) return "gone";
  const { starts_on, ends_on } = session.data;
  if (input.startsOn < starts_on || input.endsOn > ends_on) {
    return { ok: false, error: copy.errors.termOutside(rangeInWords(starts_on, ends_on)), field: "dates" };
  }
  const terms = await actor.supabase
    .from("session_terms")
    .select("id, name, starts_on, ends_on")
    .eq("school_id", actor.schoolId)
    .eq("session_id", sessionId);
  if (terms.error) return "failed";
  const others = ((terms.data ?? []) as Row[]).filter((t) => t.id !== exceptId);
  const twin = others.find((t) => sameName(t.name, name));
  if (twin) return { ok: false, error: copy.errors.termDuplicate(twin.name), field: "name" };
  const overlap = others.find((t) =>
    rangesOverlap({ startsOn: t.starts_on, endsOn: t.ends_on }, { startsOn: input.startsOn, endsOn: input.endsOn }),
  );
  if (overlap) return { ok: false, error: copy.errors.termOverlap(overlap.name), field: "dates" };
  return null;
}

function termRefusal(error: { code?: string; message?: string; hint?: string }, name: string): SetupResult {
  switch (setupErrorKind(error)) {
    case "duplicate":
      return { ok: false, error: copy.errors.termDuplicate(name), field: "name" };
    case "term_outside_session":
      return { ok: false, error: copy.errors.termOutsideUnknown, field: "dates" };
    case "term_overlap":
      return { ok: false, error: copy.errors.termOverlapUnknown, field: "dates" };
    case "in_use":
      return { ok: false, error: copy.errors.gone };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    case "invalid":
      return { ok: false, error: copy.errors.termEndsBeforeStarts, field: "dates" };
    default:
      return failed("term write", error);
  }
}

export async function addTerm(slug: string, sessionId: string, input: SessionInput): Promise<SetupResult> {
  const checked = checkTermInput(input);
  if (!checked.ok) return checked;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const clash = await termClash(actor, sessionId, checked.name, input, null);
  if (clash === "failed") return failed("term read", "read failed");
  if (clash === "gone") return { ok: false, error: copy.errors.gone };
  if (clash) return clash;

  const { data, error } = await actor.supabase
    .from("session_terms")
    .insert({
      school_id: actor.schoolId,
      session_id: sessionId,
      name: checked.name,
      starts_on: input.startsOn,
      ends_on: input.endsOn,
    })
    .select("id")
    .single();
  if (error || !data) return error ? termRefusal(error, checked.name) : failed("term insert", "no row");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "session_term",
    entityId: data.id,
    action: "session_term.created",
    payload: { session_id: sessionId, name: checked.name, starts_on: input.startsOn, ends_on: input.endsOn },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data.id };
}

export async function updateTerm(slug: string, termId: string, input: SessionInput): Promise<SetupResult> {
  const checked = checkTermInput(input);
  if (!checked.ok) return checked;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const term = await actor.supabase
    .from("session_terms")
    .select("session_id")
    .eq("id", termId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (term.error) return failed("term read", term.error);
  if (!term.data) return { ok: false, error: copy.errors.termGone };

  const clash = await termClash(actor, term.data.session_id, checked.name, input, termId);
  if (clash === "failed") return failed("term read", "read failed");
  if (clash === "gone") return { ok: false, error: copy.errors.gone };
  if (clash) return clash;

  const { data, error } = await actor.supabase
    .from("session_terms")
    .update({ name: checked.name, starts_on: input.startsOn, ends_on: input.endsOn })
    .eq("id", termId)
    .eq("school_id", actor.schoolId)
    .select("id");
  if (error) return termRefusal(error, checked.name);
  if (!data || data.length === 0) return { ok: false, error: copy.errors.termGone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "session_term",
    entityId: termId,
    action: "session_term.updated",
    payload: { name: checked.name, starts_on: input.startsOn, ends_on: input.endsOn },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: termId };
}

export async function removeTerm(slug: string, termId: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { data, error } = await actor.supabase
    .from("session_terms")
    .delete()
    .eq("id", termId)
    .eq("school_id", actor.schoolId)
    .select("id, name");
  if (error) {
    if (setupErrorKind(error) === "not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    return failed("term delete", error);
  }
  if (!data || data.length === 0) return { ok: false, error: copy.errors.termGone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "session_term",
    entityId: termId,
    action: "session_term.removed",
    payload: { name: data[0].name },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
