"use server";

/**
 * The office's "Save" for a child's APAAR ID or PEN on the child's record
 * (the families-own-details plan, P6, check 8). The database decides whether
 * the person may (the admin or whoever holds pupils.admit), what a number
 * looks like, and that another child does not hold it (set_child_id(),
 * migration 20261222170000); its refusal is put in words
 * (lib/admissions/child-ids.ts). A correction keeps the old number in the
 * record, closed, and an empty box takes the number off (one typed on the
 * wrong child). The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { childIdRefusal, isChildIdKind, CHILD_ID_WORDS, type ChildIdKind, type ChildIdOutcome } from "@/lib/admissions/child-ids";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

export type SaveChildIdResult = { ok: true; outcome: ChildIdOutcome } | { ok: false; error: string };

/** Longer than any number with spaces between its digits: refused before it reaches the database. */
const LONGEST = 40;

export async function saveChildId(slug: string, input: { studentId: string; kind: ChildIdKind; value: string }): Promise<SaveChildIdResult> {
  if (!input || !isUuid(input.studentId) || !isChildIdKind(input.kind) || typeof input.value !== "string") {
    return { ok: false, error: CHILD_ID_WORDS.errors.tryAgain };
  }
  if (input.value.length > LONGEST) return { ok: false, error: CHILD_ID_WORDS.errors.format[input.kind] };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "not_staff" ? CHILD_ID_WORDS.errors.notAllowed : CHILD_ID_WORDS.errors.tryAgain };
  const { supabase, schoolId } = gate.actor;
  const { data, error } = await supabase.rpc("set_child_id", {
    p_school: schoolId,
    p_student: input.studentId,
    p_kind: input.kind,
    p_value: input.value,
  });
  if (error) {
    if (!error.hint?.startsWith("child_id_")) console.error("[child-ids] set_child_id failed:", error);
    return { ok: false, error: childIdRefusal(error.hint, input.kind) };
  }
  const outcome: ChildIdOutcome = data === "added" || data === "changed" || data === "removed" ? data : "unchanged";
  if (outcome !== "unchanged") revalidatePath(`/${slug}/students/${input.studentId}`);
  return { ok: true, outcome };
}
