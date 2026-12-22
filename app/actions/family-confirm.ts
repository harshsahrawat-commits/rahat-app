"use server";

/**
 * The office asks a family to look at their child's details again (the
 * families plan, P5, reading 4; audit F-009 a, F-005 a):
 *
 *   askFamilyToCheck() — one detail of one child, with an optional note
 *   (ask_family_to_check(), 20261222185000). The family finds "Check Aarav's
 *   details" in their Waiting for you until they confirm the
 *   details, or change that one when the child has only one of it.
 *
 *   askFamilyToConfirm() — every detail of one child, with an optional reason
 *   (ask_families_to_confirm()): the details read Unconfirmed again until the
 *   family confirms.
 *
 *   askFamiliesToConfirm() — the same for every child the person admits in the
 *   Sections named (the whole school, a Class, a Section), read again here so
 *   the page never sends the children.
 *
 * The database decides who may ask: whoever admits children, for the children
 * their work reaches, and the admin; and only while the child is at the
 * school. The checks here come first so a refusal arrives in plain words.
 */

import { revalidatePath } from "next/cache";
import { type NotConfirmedRow, UNPLACED } from "@/app/[school]/students/confirmation";
import { CONFIRM_COPY } from "@/app/[school]/students/[studentId]/copy";
import { isCheckField, NOTE_LONGEST, REASON_LONGEST } from "@/lib/parent/confirmation";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

const words = CONFIRM_COPY.errors;

export type AskSent = { ok: true; asked: number } | { ok: false; error: string };

function gateError(refusal: string): string {
  return refusal === "sign_in" ? words.signIn : refusal === "try_again" ? words.tryAgain : words.notAllowed;
}

function clean(text: unknown): string | null {
  const t = typeof text === "string" ? text.replace(/\r\n/g, "\n").trim() : "";
  return t === "" ? null : t;
}

export async function askFamilyToCheck(slug: string, input: { studentId: string; field: string; note?: string | null }): Promise<AskSent> {
  if (!isUuid(input?.studentId)) return { ok: false, error: words.notAllowed };
  if (!isCheckField(input?.field)) return { ok: false, error: words.field };
  const note = clean(input.note);
  if (note !== null && note.length > NOTE_LONGEST) return { ok: false, error: words.note };

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateError(gate.refusal) };
  const { supabase, schoolId } = gate.actor;
  const studentId = input.studentId.toLowerCase();
  const child = await supabase.from("students").select("id").eq("id", studentId).eq("school_id", schoolId).maybeSingle();
  if (child.error) return failed(child.error);
  if (!child.data) return { ok: false, error: words.notAllowed };

  const { error } = await supabase.rpc("ask_family_to_check", { p_student: studentId, p_field: input.field, p_note: note ?? undefined });
  if (error) return refused(error);
  revalidatePath(`/${slug}/students/${studentId}`);
  return { ok: true, asked: 1 };
}

export async function askFamilyToConfirm(slug: string, input: { studentId: string; reason?: string | null }): Promise<AskSent> {
  if (!isUuid(input?.studentId)) return { ok: false, error: words.notAllowed };
  const reason = clean(input.reason);
  if (reason !== null && reason.length > REASON_LONGEST) return { ok: false, error: words.reason };

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateError(gate.refusal) };
  const { supabase, schoolId } = gate.actor;
  const studentId = input.studentId.toLowerCase();
  const child = await supabase.from("students").select("id").eq("id", studentId).eq("school_id", schoolId).maybeSingle();
  if (child.error) return failed(child.error);
  if (!child.data) return { ok: false, error: words.notAllowed };

  const { error } = await supabase.rpc("ask_families_to_confirm", { p_students: [studentId], p_reason: reason ?? undefined });
  if (error) return refused(error);
  revalidatePath(`/${slug}/students/${studentId}`);
  return { ok: true, asked: 1 };
}

export async function askFamiliesToConfirm(slug: string, input: { sections: string[]; reason?: string | null }): Promise<AskSent> {
  const sections = new Set(Array.isArray(input?.sections) ? input.sections.map(String) : []);
  if (sections.size === 0) return { ok: false, error: words.notAllowed };
  const reason = clean(input.reason);
  if (reason !== null && reason.length > REASON_LONGEST) return { ok: false, error: words.reason };

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateError(gate.refusal) };
  const { supabase, schoolId } = gate.actor;
  // Only the children the person admits come back, so nobody else's family is asked.
  const listed = await supabase.rpc("families_not_confirmed", { p_school: schoolId });
  if (listed.error) return failed(listed.error);
  const rows: NotConfirmedRow[] = listed.data ?? [];
  const ids = rows.filter((r) => sections.has(r.section_id ?? UNPLACED)).flatMap((r) => r.children);
  if (ids.length === 0) return { ok: false, error: words.notAllowed };

  const { data, error } = await supabase.rpc("ask_families_to_confirm", { p_students: ids, p_reason: reason ?? undefined });
  if (error) return refused(error);
  revalidatePath(`/${slug}/students`);
  return { ok: true, asked: typeof data === "number" ? data : ids.length };
}

function refused(error: { code?: string; hint?: string; message?: string }): AskSent {
  if (error.code === "42501") return { ok: false, error: words.notAllowed };
  if (error.hint === "field") return { ok: false, error: words.field };
  if (error.hint === "note") return { ok: false, error: words.note };
  if (error.hint === "reason") return { ok: false, error: words.reason };
  return failed(error);
}

function failed(error: { code?: string; message?: string }): AskSent {
  if (error.code === "42501") return { ok: false, error: words.notAllowed };
  console.error("[family-confirm] ask failed:", error);
  return { ok: false, error: words.tryAgain };
}
