"use server";

/**
 * A child's visit to the medical room (Harsh, 22 December 2026):
 *
 *   addMedicalVisit() — the nurse writes the visit: why the child came, what
 *   was given, still here, back to class or sent home, and whether the family
 *   is told (always, unless the school allows a child of this age a private visit).
 *   finishMedicalVisit() — how a visit left open ended, and what else was given.
 *   markVisitWrong() — a visit written on the wrong child; it stays, marked.
 *
 * The database decides who may (the medical room alone, never the admin) and
 * holds every rule (add_medical_visit(), finish_medical_visit(),
 * medical_visit_in_error(); migration 20261223200000). The checks here come
 * first only so a refusal arrives in plain words. The school comes from the
 * address (#34), and the child or the visit must be that school's.
 */

import { revalidatePath } from "next/cache";
import { MEDICAL_ROOM_COPY } from "@/app/[school]/medical-room/copy";
import { todayInIndia } from "@/lib/attendance/register";
import { isVisitOutcome, isVisitReason, momentOn } from "@/lib/medical-room/visits";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

const words = MEDICAL_ROOM_COPY.errors;
const LONGEST = 500;

export type VisitSaved = { ok: true } | { ok: false; error: string };

const refuse = (error: string): VisitSaved => ({ ok: false, error });
const gateError = (refusal: string) => (refusal === "sign_in" ? words.signIn : refusal === "try_again" ? words.tryAgain : words.notAllowed);
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() || null : null);

export type NewVisit = {
  studentId: string;
  reason: string;
  details: string;
  given: string;
  /** "10:40", or empty for now. */
  cameAt: string;
  /** Empty while the child is still here. */
  outcome: string;
  leftAt: string;
  tellFamily: boolean;
  /** The form's own key: the same press again saves nothing twice. */
  key: string;
};

export async function addMedicalVisit(slug: string, input: NewVisit): Promise<VisitSaved> {
  if (!isUuid(input?.studentId)) return refuse(words.child);
  if (!isUuid(input.key)) return refuse(words.tryAgain);
  if (!isVisitReason(input.reason)) return refuse(words.reason);
  const details = text(input.details);
  const given = text(input.given);
  if ((details?.length ?? 0) > LONGEST || (input.reason === "other" && !details)) return refuse(words.details);
  if ((given?.length ?? 0) > LONGEST) return refuse(words.given);
  const outcome = input.outcome || null;
  if (outcome !== null && !isVisitOutcome(outcome)) return refuse(words.ending);
  const today = todayInIndia();
  const cameAt = momentOn(today, input.cameAt);
  if (cameAt === undefined) return refuse(words.cameAt);
  const leftAt = momentOn(today, outcome ? input.leftAt : "");
  if (leftAt === undefined) return refuse(words.leftAt);
  // Anything but a plain yes asks for a private visit: a mistake here must not tell a family. The database
  // refuses it unless the school allows this child one (medical_visit_may_be_private()).
  const tell = input.tellFamily === true;

  const gate = await staffForAction(slug);
  if (!gate.ok) return refuse(gateError(gate.refusal));
  const { supabase, schoolId } = gate.actor;
  const studentId = input.studentId.toLowerCase();
  const child = await supabase.from("students").select("id").eq("id", studentId).eq("school_id", schoolId).maybeSingle();
  if (child.error) return failed(child.error);
  if (!child.data) return refuse(words.child);

  const { error } = await supabase.rpc("add_medical_visit", {
    p_student: studentId,
    p_reason: input.reason,
    p_details: details,
    p_given: given,
    p_came_at: cameAt,
    p_outcome: outcome,
    p_left_at: leftAt,
    p_tell_family: tell,
    p_key: input.key.toLowerCase(),
  });
  if (error?.code === "42501") return refuse(words.child);
  if (error && isOpen(error)) {
    // The visit in the way may be one she can't read: a colleague kept it from the child's family, and she is his
    // parent. Then the words must not tell her that there is one (review of #2016).
    const inTheWay = await supabase
      .from("medical_visits")
      .select("id")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .eq("came_on", today)
      .is("outcome", null)
      .is("in_error_at", null)
      .maybeSingle();
    if (inTheWay.error) return failed(inTheWay.error);
    return refuse(inTheWay.data ? words.open : words.stillHere);
  }
  if (error) return failed(error);
  redraw(slug, studentId);
  return { ok: true };
}

export async function finishMedicalVisit(slug: string, input: { visitId: string; outcome: string; given: string; leftAt: string }): Promise<VisitSaved> {
  if (!isUuid(input?.visitId)) return refuse(words.notAllowed);
  if (!isVisitOutcome(input.outcome)) return refuse(words.ending);
  const given = text(input.given);
  if ((given?.length ?? 0) > LONGEST) return refuse(words.given);

  const found = await visitOfSchool(slug, input.visitId);
  if (!found.ok) return found;
  const { supabase, visit } = found;
  // The time is on the visit's own day, which can be an earlier one that nobody finished.
  const leftAt = momentOn(visit.came_on, input.leftAt);
  if (leftAt === undefined) return refuse(words.leftAt);
  const { error } = await supabase.rpc("finish_medical_visit", { p_visit: visit.id, p_outcome: input.outcome, p_given: given, p_left_at: leftAt });
  if (error) return failed(error);
  redraw(slug, visit.student_id);
  return { ok: true };
}

export async function markVisitWrong(slug: string, input: { visitId: string }): Promise<VisitSaved> {
  if (!isUuid(input?.visitId)) return refuse(words.notAllowed);
  const found = await visitOfSchool(slug, input.visitId);
  if (!found.ok) return found;
  const { supabase, visit } = found;
  const { error } = await supabase.rpc("medical_visit_in_error", { p_visit: visit.id });
  if (error) return failed(error);
  redraw(slug, visit.student_id);
  return { ok: true };
}

/** The visit, when it is one of the school in the address that the person reads. */
async function visitOfSchool(slug: string, visitId: string) {
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false as const, error: gateError(gate.refusal) };
  const { supabase, schoolId } = gate.actor;
  const visit = await supabase.from("medical_visits").select("id, student_id, came_on").eq("id", visitId.toLowerCase()).eq("school_id", schoolId).maybeSingle();
  if (visit.error) return { ok: false as const, error: said(visit.error) };
  if (!visit.data) return { ok: false as const, error: words.notAllowed };
  return { ok: true as const, supabase, visit: visit.data };
}

function redraw(slug: string, studentId: string) {
  revalidatePath(`/${slug}/medical-room`);
  revalidatePath(`/${slug}/students/${studentId}`);
}

/** What the database's own checks mean, by the hint each one carries. */
const HINTS: Record<string, string> = {
  reason: words.reason,
  details: words.details,
  given: words.given,
  came_at: words.cameAt,
  outcome: words.ending,
  left_at: words.leftAt,
  tell_family: words.tellFamily,
  saved: words.saved,
  finished: words.finished,
  in_error: words.wrong,
};

/** Refused because the child has a visit of today still open. Two nurses at once: the index that keeps one open visit a child refuses the second, with no hint. */
const isOpen = (error: { code?: string; hint?: string | null }) => error.hint === "open" || (error.code === "23505" && !error.hint);

function said(error: { code?: string; hint?: string | null; message?: string }): string {
  if (error.code === "42501") return words.notAllowed;
  const known = error.hint ? HINTS[error.hint] : undefined;
  if (known) return known;
  console.error("[medical-visits] save failed:", error.code, error.message);
  return words.tryAgain;
}

const failed = (error: { code?: string; hint?: string | null; message?: string }): VisitSaved => refuse(said(error));
