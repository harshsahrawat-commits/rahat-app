"use server";

/**
 * The office's "Save" when it corrects a child's first admission from the
 * school's admission register (#1895, option B): the day the child first
 * joined the school and the Class they joined, with a reason. The database
 * decides everything (correct_first_admission(), migration 20261227140000):
 * who may (whoever admits this child, the admin included), that the
 * admission's day and Class are still the ones the page showed, that the day
 * is no later than today (unless it is the day that stands), their last day or a day the school already has the
 * child on record (in a Section, a house, club or team, a bus, a library
 * book), and no earlier than their birth, and that the Class is the
 * school's. It keeps what stood before beside the reason and clears what the
 * list import marked as filled in. Its refusals are put in words
 * (lib/admissions/first-admission-words.ts). Certificates already issued
 * are never changed. The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { FIRST_ADMISSION_WHY_MAX, FIRST_ADMISSION_WORDS as W, firstAdmissionRefusal, isFirstAdmissionRefusal } from "@/lib/admissions/first-admission-words";
import { isIsoDay } from "@/lib/timetable/cover-day";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

export type CorrectFirstAdmissionResult = { ok: true } | { ok: false; error: string };

export async function correctFirstAdmission(
  slug: string,
  input: { studentId: string; was: string; wasClassLevelId: string | null; admittedOn: string; classLevelId: string; why: string },
): Promise<CorrectFirstAdmissionResult> {
  if (!input || !isUuid(input.studentId) || !isIsoDay(input.was) || typeof input.why !== "string") return { ok: false, error: W.errors.tryAgain };
  if (input.wasClassLevelId !== null && !isUuid(input.wasClassLevelId)) return { ok: false, error: W.errors.tryAgain };
  if (!isIsoDay(input.admittedOn)) return { ok: false, error: W.errors.dayNeeded };
  if (!isUuid(input.classLevelId)) return { ok: false, error: W.errors.classNeeded };
  // The same test the database makes, so a reason that is only spaces, or too long, is answered at once.
  // Counted in characters, as the database's char_length() counts them, so an emoji counts once.
  const why = input.why.trim().replace(/\s+/g, " ");
  if (why === "" || Array.from(why).length > FIRST_ADMISSION_WHY_MAX) return { ok: false, error: W.errors.needsReason };
  // Who is asking, signed in again (staffForAction asks Supabase Auth), before anything is written.
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "not_staff" ? W.errors.notAllowed : W.errors.tryAgain };
  const { supabase } = gate.actor;
  const { error } = await supabase.rpc("correct_first_admission", {
    p_student: input.studentId,
    p_was: input.was,
    p_was_class: input.wasClassLevelId,
    p_admitted_on: input.admittedOn,
    p_class_level: input.classLevelId,
    p_why: why,
  });
  if (error) {
    if (!isFirstAdmissionRefusal(error.hint)) console.error("[first-admission] correct_first_admission failed:", error);
    return { ok: false, error: firstAdmissionRefusal(error.hint) };
  }
  revalidatePath(`/${slug}/students/${input.studentId}`);
  return { ok: true };
}
