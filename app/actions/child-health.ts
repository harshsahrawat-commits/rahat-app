"use server";

/**
 * A child's health on his page (the families-own-details plan, P3; audit
 * F-002 b, F-003; docs/school-architecture.md, "Health information"):
 *
 *   recordHealthFact() — the medical room changes one standing fact (blood
 *   group, conditions, allergies, regular medicines, or its own notes). The
 *   database lets only the medical room write student_health
 *   (student_health_insert/_update, 20261221200000) and keeps every change of
 *   the four facts with the nurse's name (20261222130000), so a refusal is
 *   anyone else; the family records the same facts from their own page.
 *
 *   addHealthNote() — whoever reads the child's full health, but the admin,
 *   adds a dated note (add_health_note(), 20261222130000), which can never be
 *   changed or deleted.
 *
 * The school comes from the address (#34), and the child must be that
 * school's. The checks here come first so a refusal arrives in plain words.
 */

import { revalidatePath } from "next/cache";
import { HEALTH_COPY } from "@/app/[school]/students/[studentId]/copy";
import { BLOOD_GROUPS } from "@/lib/parent/details";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import type { Database } from "@/lib/supabase/database.types";

const words = HEALTH_COPY.errors;

/** The facts the medical room keeps on student_health: the four the family keeps too, and its own notes. */
const FACTS = ["blood_group", "conditions", "allergies", "medicines", "notes"] as const;
export type HealthFact = (typeof FACTS)[number];

export type HealthSaved = { ok: true } | { ok: false; error: string };

const LONGEST = 500;

type HealthColumns = Pick<Database["public"]["Tables"]["student_health"]["Update"], HealthFact>;

/** The one column to write. */
function change(field: HealthFact, value: string | null): HealthColumns {
  const columns: HealthColumns = {};
  columns[field] = value;
  return columns;
}

function gateError(refusal: string): string {
  return refusal === "sign_in" ? words.signIn : refusal === "try_again" ? words.tryAgain : words.notAllowed;
}

type Supabase = Extract<Awaited<ReturnType<typeof staffForAction>>, { ok: true }>["actor"]["supabase"];

/** The child, if he is this school's. */
function childOfSchool(supabase: Supabase, schoolId: string, studentId: string) {
  return supabase.from("students").select("id").eq("id", studentId).eq("school_id", schoolId).maybeSingle();
}

export async function recordHealthFact(slug: string, input: { studentId: string; field: string; value: string | null }): Promise<HealthSaved> {
  if (!isUuid(input?.studentId) || !(FACTS as readonly string[]).includes(input?.field)) return { ok: false, error: words.notAllowed };
  const field = input.field as HealthFact;
  const raw = typeof input.value === "string" ? input.value.replace(/\r\n/g, "\n").trim() : "";
  let value: string | null = raw === "" ? null : raw;
  if (field === "blood_group" && value !== null) {
    value = value.replace(/\s/g, "").toUpperCase();
    if (!(BLOOD_GROUPS as readonly string[]).includes(value)) return { ok: false, error: words.bloodGroup };
  }
  if (value !== null && value.length > LONGEST) return { ok: false, error: words.tooLong };

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateError(gate.refusal) };
  const { supabase, schoolId } = gate.actor;
  const studentId = input.studentId.toLowerCase();
  const child = await childOfSchool(supabase, schoolId, studentId);
  if (child.error) return failed(child.error);
  if (!child.data) return { ok: false, error: words.notAllowed };

  // His row, when the medical room may change it; row-level security answers
  // no row to anyone else, and refuses them a new one.
  const updated = await supabase
    .from("student_health")
    .update(change(field, value))
    .eq("school_id", schoolId)
    .eq("student_id", studentId)
    .select("id");
  if (updated.error) return failed(updated.error);
  if ((updated.data ?? []).length === 0) {
    if (value === null) {
      // Nothing to take away, or not theirs to change: ask which.
      const seen = await supabase.rpc("schools_i_record_health");
      if (seen.error) return failed(seen.error);
      if (!(seen.data ?? []).includes(schoolId)) return { ok: false, error: words.notAllowed };
    } else {
      const inserted = await supabase.from("student_health").insert({ school_id: schoolId, student_id: studentId, ...change(field, value) });
      if (inserted.error) return failed(inserted.error);
    }
  }
  revalidatePath(`/${slug}/students/${studentId}`);
  return { ok: true };
}

export async function addHealthNote(slug: string, input: { studentId: string; body: string }): Promise<HealthSaved> {
  if (!isUuid(input?.studentId)) return { ok: false, error: words.noteNotAllowed };
  const body = typeof input.body === "string" ? input.body.replace(/\r\n/g, "\n").trim() : "";
  if (body === "" || body.length > LONGEST) return { ok: false, error: words.note };

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "not_staff" ? words.noteNotAllowed : gateError(gate.refusal) };
  const { supabase, schoolId } = gate.actor;
  const studentId = input.studentId.toLowerCase();
  const child = await childOfSchool(supabase, schoolId, studentId);
  if (child.error) return failed(child.error);
  if (!child.data) return { ok: false, error: words.noteNotAllowed };

  const { error } = await supabase.rpc("add_health_note", { p_student: studentId, p_body: body });
  if (error) {
    if (error.code === "42501") return { ok: false, error: words.noteNotAllowed };
    if (error.hint === "body") return { ok: false, error: words.note };
    return failed(error);
  }
  revalidatePath(`/${slug}/students/${studentId}`);
  return { ok: true };
}

/** A refusal by row-level security is not the person's mistake to retry; anything else is logged and is "try again". */
function failed(error: { code?: string; message?: string }): HealthSaved {
  if (error.code === "42501") return { ok: false, error: words.notAllowed };
  console.error("[child-health] save failed:", error);
  return { ok: false, error: words.tryAgain };
}
