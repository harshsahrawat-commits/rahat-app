"use server";

/**
 * A child leaving the school, from the child's page (the documents' signing
 * tail, S3): the last day and the reason, recorded by whoever admits
 * children (pupils.admit, the office by default; "... and record a child
 * leaving", lib/permissions/catalogue.ts). withdraw_student() runs as the
 * person, so the table rules on admissions and places hold the same line:
 * the child's place ends that day, marked withdrawn, their admission ends
 * with the day and the reason, and the ledger records it. Nothing is
 * deleted, and the family still sees the child. The school comes from the
 * address (#34).
 */

import { revalidatePath } from "next/cache";
import { LEAVING_COPY } from "@/app/[school]/students/[studentId]/copy";
import { todayInIndia } from "@/lib/attendance/register";
import { cleanLeavingReason, leavingProblem } from "@/lib/admissions/leaving";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

const words = LEAVING_COPY.errors;

type DbError = { code?: string; hint?: string | null; message?: string };

/** The database's refusal in words; anything unexpected is logged and is "try again". */
function refusal(error: DbError): string {
  if (error.hint === "not_admitted") return words.notAdmitted;
  if (error.hint === "place_after_leaving") return words.placeAfter;
  if (error.hint === "admission_is_dated") return words.day;
  // A mark in one of the child's groups, a whole Section's or one they were ticked into, on a test held after that day (#981).
  if (error.hint === "membership_would_strand_marks") return words.marksAfter;
  // A mark in a test with no date yet that only a tick the leaving removes explains: no test was held after the day (#1063).
  if (error.hint === "membership_has_undated_marks") return words.marksUndated;
  // A last day before the place or the admission began (their date checks).
  if (error.code === "23514") return words.tooEarly;
  if (error.code === "42501") return words.notAllowed;
  console.error("[leaving] withdraw_student failed:", error);
  return words.tryAgain;
}

export async function recordLeaving(
  slug: string,
  input: { studentId: string; lastDay: string; reason: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(input?.studentId)) return { ok: false, error: words.notAdmitted };
  const problem = leavingProblem({ lastDay: input.lastDay, reason: input.reason }, todayInIndia());
  if (problem) return { ok: false, error: words[problem] };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "try_again" ? words.tryAgain : words.notAllowed };
  if (!can(gate.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  const studentId = input.studentId.toLowerCase();
  // The child must be the school's in the address: withdraw_student() finds the admission by the child alone.
  const { data: child, error: readError } = await gate.actor.supabase
    .from("students")
    .select("id")
    .eq("id", studentId)
    .eq("school_id", gate.actor.schoolId)
    .maybeSingle();
  if (readError) return { ok: false, error: refusal(readError) };
  if (!child) return { ok: false, error: words.notAdmitted };
  const { error } = await gate.actor.supabase.rpc("withdraw_student", {
    p_student_id: studentId,
    p_on: input.lastDay,
    p_reason: cleanLeavingReason(input.reason)!,
  });
  if (error) return { ok: false, error: refusal(error) };
  revalidatePath(`/${slug}/students/${studentId}`);
  return { ok: true };
}
