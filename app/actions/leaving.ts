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
 *
 * And the correction of a last day already recorded (#1871):
 * correct_last_day() takes the leaving back and records it again on the
 * right day in one step (migration 20261226210000), so every check of the
 * first time is made again; preview_last_day() answers with the same list,
 * or the same refusal, and saves nothing.
 */

import { revalidatePath } from "next/cache";
import { LEAVING_COPY } from "@/app/[school]/students/[studentId]/copy";
import { readLastDayChange } from "@/app/[school]/students/[studentId]/last-day-read";
import { todayInIndia } from "@/lib/attendance/register";
import { cleanLeavingReason, leavingProblem } from "@/lib/admissions/leaving";
import { isValidISODate } from "@/lib/dates";
import type { LastDayChange } from "@/lib/leaving/correct-last-day";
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
  // A day he was marked in the attendance register lies after it (enrollments_guard()).
  if (error.hint === "place_would_strand_attendance") return words.attendanceAfter;
  // One of the child's groups belongs to a session that ends before that day (#1667).
  if (error.hint === "membership_outside_session") return words.nextSession;
  // Only a correction meets these four (last_day_corrected()).
  if (error.hint === "last_day_not_recorded") return words.notRecorded;
  if (error.hint === "last_day_changed") return words.changedSince;
  if (error.hint === "last_day_same") return words.sameDay;
  if (error.hint === "last_day_needs_reason") return words.why;
  // A last day before the place or the admission began (their date checks).
  if (error.code === "23514") return words.tooEarly;
  if (error.code === "42501") return words.notAllowed;
  console.error("[leaving] failed:", error);
  return words.tryAgain;
}

/** Whoever admits children at the school in the address, and the child there; `gone` is what to say when there is none. */
async function officeFor(slug: string, rawStudentId: string, gone: string) {
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false as const, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "try_again" ? words.tryAgain : words.notAllowed };
  if (!can(gate.actor, "pupils.admit")) return { ok: false as const, error: words.notAllowed };
  const studentId = rawStudentId.toLowerCase();
  // The child must be the school's in the address: the database's functions find the admission by the child alone.
  const { data: child, error } = await gate.actor.supabase
    .from("students")
    .select("id")
    .eq("id", studentId)
    .eq("school_id", gate.actor.schoolId)
    .maybeSingle();
  if (error) return { ok: false as const, error: refusal(error) };
  if (!child) return { ok: false as const, error: gone };
  return { ok: true as const, studentId, supabase: gate.actor.supabase, schoolId: gate.actor.schoolId };
}

export async function recordLeaving(
  slug: string,
  input: { studentId: string; lastDay: string; reason: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(input?.studentId)) return { ok: false, error: words.notAdmitted };
  const problem = leavingProblem({ lastDay: input.lastDay, reason: input.reason }, todayInIndia());
  if (problem) return { ok: false, error: words[problem] };
  const office = await officeFor(slug, input.studentId, words.notAdmitted);
  if (!office.ok) return office;
  const { error } = await office.supabase.rpc("withdraw_student", {
    p_student_id: office.studentId,
    p_on: input.lastDay,
    p_reason: cleanLeavingReason(input.reason)!,
  });
  if (error) return { ok: false, error: refusal(error) };
  revalidatePath(`/${slug}/students/${office.studentId}`);
  return { ok: true };
}

/** What is wrong with a corrected day before anything is sent, in words; the reason is asked for only when saving. */
function correctionProblem(input: { studentId: string; from: string; lastDay: string }, why: string): string | null {
  if (!isUuid(input?.studentId)) return words.notRecorded;
  if (typeof input.from !== "string" || !isValidISODate(input.from)) return words.changedSince;
  const problem = leavingProblem({ lastDay: input.lastDay, reason: why }, todayInIndia());
  if (problem) return problem === "reason" ? words.why : words[problem];
  return input.lastDay === input.from ? words.sameDay : null;
}

/** For whoever admits the child: what moving their last day would change, or why it can't, before Save. */
export async function previewLastDay(
  slug: string,
  input: { studentId: string; from: string; lastDay: string },
): Promise<{ ok: true; change: LastDayChange } | { ok: false; error: string }> {
  const problem = correctionProblem(input, "shown before saving");
  if (problem) return { ok: false, error: problem };
  const office = await officeFor(slug, input.studentId, words.notRecorded);
  if (!office.ok) return office;
  const { data, error } = await office.supabase.rpc("preview_last_day", { p_student: office.studentId, p_from: input.from, p_on: input.lastDay });
  if (error) return { ok: false, error: refusal(error) };
  try {
    return { ok: true, change: await readLastDayChange(office.supabase, office.schoolId, data) };
  } catch (e) {
    console.error("[leaving] the names of a corrected last day failed:", e);
    return { ok: false, error: words.tryAgain };
  }
}

/**
 * For whoever admits the child: their recorded last day (`from`, the one the
 * page showed) moves to `lastDay`. Answers with what changed and what could
 * not come back; null when it was saved, something could not come back and Rahat
 * could not read its name.
 */
export async function correctLastDay(
  slug: string,
  input: { studentId: string; from: string; lastDay: string; why: string },
): Promise<{ ok: true; change: LastDayChange | null } | { ok: false; error: string }> {
  const problem = correctionProblem(input, input?.why);
  if (problem) return { ok: false, error: problem };
  const office = await officeFor(slug, input.studentId, words.notRecorded);
  if (!office.ok) return office;
  const { data, error } = await office.supabase.rpc("correct_last_day", {
    p_student: office.studentId,
    p_from: input.from,
    p_on: input.lastDay,
    p_why: cleanLeavingReason(input.why)!,
  });
  if (error) return { ok: false, error: refusal(error) };
  revalidatePath(`/${slug}/students/${office.studentId}`);
  try {
    return { ok: true, change: await readLastDayChange(office.supabase, office.schoolId, data) };
  } catch (e) {
    console.error("[leaving] the names of a corrected last day failed:", e);
    // It is saved. Null says that something could not be given back and has no
    // name here; with everything given back, nobody is sent to look for it.
    const nothingMissing = (data as { missing?: unknown[] } | null)?.missing?.length === 0;
    return { ok: true, change: nothingMissing ? { changes: [], missing: [] } : null };
  }
}
