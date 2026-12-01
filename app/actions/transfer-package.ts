"use server";

/**
 * "Marked in UDISE+" on a leaving child's school transfer package (L8b of
 * docs/leaving-plan.md, Part 7): the office, or the admin, says they marked
 * the child "Left School with TC" in UDISE+, which clears the reminder in
 * their Waiting for you. mark_udise_released() runs as the person and
 * decides who may and whether the leaving is recorded (migration
 * 20261202120000); a second press keeps the first mark. The school comes
 * from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { TRANSFER_WORDS } from "@/lib/leaving/transfer-package";

const UDISE_ERRORS = TRANSFER_WORDS.udise.errors;

export async function markUdiseReleased(slug: string, studentId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(studentId)) return { ok: false, error: UDISE_ERRORS.notRecorded };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? UDISE_ERRORS.signIn : gate.refusal === "try_again" ? UDISE_ERRORS.tryAgain : UDISE_ERRORS.notAllowed };
  if (!can(gate.actor, "pupils.admit")) return { ok: false, error: UDISE_ERRORS.notAllowed };
  const id = studentId.toLowerCase();
  const { error } = await gate.actor.supabase.rpc("mark_udise_released", { p_school: gate.actor.schoolId, p_student: id });
  if (error) {
    if (error.hint === "transfer_not_recorded") return { ok: false, error: UDISE_ERRORS.notRecorded };
    if (error.hint === "transfer_not_allowed" || error.code === "42501") return { ok: false, error: UDISE_ERRORS.notAllowed };
    console.error("[transfer] mark_udise_released failed:", error.code, error.message);
    return { ok: false, error: UDISE_ERRORS.tryAgain };
  }
  revalidatePath(`/${slug}/students/${id}`);
  revalidatePath(`/${slug}`);
  return { ok: true };
}
