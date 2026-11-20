"use server";

/**
 * An admission entered by mistake, taken back from the child's record (#575;
 * lib/admissions/entered-in-error.ts): by whoever admits children
 * (pupils.admit, the office by default). enter_admission_in_error() holds
 * every rule and does it in one database step; the checks here come first
 * so a refusal arrives in plain words. The school comes from the address
 * (#34), and the child must be that school's.
 *
 * It answers with the application the child was accepted from, when there
 * was one, so the page can take the office back to it, and with how the
 * correction to the Class teacher went when the child had a Section
 * (lib/admissions/tell-class-teacher.ts; the owner, 20 November 2026): a
 * short best-effort email, so the teacher told about a new child is told the
 * child is not joining. The family is not written to.
 */

import { revalidatePath } from "next/cache";
import { ERROR_COPY } from "@/app/[school]/students/[studentId]/copy";
import { cleanErrorNote } from "@/lib/admissions/entered-in-error";
import { tellClassTeacherTakenBack, type TeacherTold } from "@/lib/admissions/tell-class-teacher";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

const words = ERROR_COPY.errors;

type DbError = { code?: string; hint?: string | null; message?: string };

/** The database's refusal in words; anything unexpected is logged and is "try again". */
function refusal(error: DbError): string {
  switch (error.hint) {
    case "not_admitted":
      return words.notAdmitted;
    case "admission_error_has_history":
      return words.hasHistory;
    case "admission_error_too_late":
      return words.tooLate;
    case "admission_error_has_attendance":
    case "place_would_strand_attendance":
      return words.hasAttendance;
    case "admission_error_has_marks":
      return words.hasMarks;
    case "admission_error_note":
      return words.note;
    case "admission_error_not_allowed":
      return words.notAllowed;
  }
  if (error.code === "42501") return words.notAllowed;
  console.error("[entered-in-error] enter_admission_in_error failed:", error);
  return words.tryAgain;
}

export type EnteredInErrorResult =
  | { ok: true; applicationId: string | null; /** How the Class teacher's correction went; null when the child was in no Section. */ teacher: TeacherTold | null }
  | { ok: false; error: string };

export async function enterAdmissionInError(
  slug: string,
  input: { studentId: string; note: string },
): Promise<EnteredInErrorResult> {
  if (!isUuid(input?.studentId)) return { ok: false, error: words.notAdmitted };
  const note = cleanErrorNote(input.note);
  if (note === undefined) return { ok: false, error: words.note };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "try_again" ? words.tryAgain : words.notAllowed };
  if (!can(gate.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  const studentId = input.studentId.toLowerCase();
  // The child must be the school's in the address: the function finds the admission by the child alone.
  const { data: child, error: readError } = await gate.actor.supabase
    .from("students")
    .select("id, full_name")
    .eq("id", studentId)
    .eq("school_id", gate.actor.schoolId)
    .maybeSingle();
  if (readError) return { ok: false, error: refusal(readError) };
  if (!child) return { ok: false, error: words.notAdmitted };
  const { data, error } = await gate.actor.supabase.rpc("enter_admission_in_error", { p_student_id: studentId, p_note: note ?? undefined });
  if (error) return { ok: false, error: refusal(error) };
  const done = data as { application_id?: string | null; section_id?: string | null; first_day?: string | null } | null;
  const applicationId = done?.application_id ?? null;
  // The admission is taken back whatever happens here: the correction is best effort and never throws.
  const teacher =
    done?.section_id && done.first_day
      ? await tellClassTeacherTakenBack(gate.actor, { studentId, sectionId: done.section_id, childName: child.full_name, firstDay: done.first_day })
      : null;
  revalidatePath(`/${slug}/students/${studentId}`);
  revalidatePath(`/${slug}/students`);
  if (applicationId) revalidatePath(`/${slug}/admissions/${applicationId}`);
  return { ok: true, applicationId, teacher };
}
