"use server";

/**
 * Moving a child to another Section of their Class mid-year, from the child's
 * record (docs/build-plan.md, 4.1; lib/school/section-move.ts): the new
 * Section, the first day there and, if given, a roll number. From today,
 * move_student() runs as the person, so the table rule on places decides who
 * may: whoever holds pupils.place for both Sections (the Section allotment
 * teacher for the Class, or the admin; the owner, 3 October 2026, audit F-172
 * (a)). The old place ends the day before, marked as a Section change, the
 * new one begins, the ledger records it, and the child's groups follow
 * (#1001). For a later day, plan_section_move() saves a plan instead, which
 * asks the same of the person, and Rahat makes the move at five past
 * midnight in India on its day (migration 20261222215000); the same people
 * may call a waiting plan off (callOffMove). Nothing is deleted. The school
 * comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { moveCopy } from "@/app/[school]/students/[studentId]/copy";
import { todayInIndia } from "@/lib/attendance/register";
import { can } from "@/lib/permissions/check";
import { cleanRollNo, moveProblem } from "@/lib/school/section-move";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";

const words = moveCopy(DEFAULT_TERMS).errors;

type DbError = { code?: string; hint?: string | null; message?: string };

/** The database's refusal in words; anything unexpected is logged and is "try again". */
function refusal(error: DbError): string {
  // The place has a last day already: a move or a leaving recorded since the page opened.
  if (error.hint === "place_is_dated") return words.dated;
  if (error.hint === "move_same_session") return words.sameClass;
  if (error.hint === "move_date") return words.tooEarly;
  if (error.hint === "place_outside_session") return words.afterSession;
  // Attendance marked in the old Section on the first day or later would be left outside any place.
  if (error.hint === "place_would_strand_attendance") return words.attendanceAfter;
  if (error.hint === "membership_would_strand_marks") return words.marksAfter;
  if (error.hint === "membership_has_undated_marks") return words.marksUndated;
  // A plan's own refusals (plan_section_move(), call_off_section_move()).
  if (error.hint === "move_same_class") return words.sameClass;
  if (error.hint === "not_admitted") return words.notPlaced;
  if (error.hint === "roll_no_too_long") return words.rollTooLong;
  // The later day became today while the form was open: a plan needs a later day, and only Rahat moves from one.
  if (error.hint === "move_plan_day" || error.hint === "move_ahead_is_planned") return words.dayTurned;
  if (error.hint === "move_plan_settled") return words.settled;
  // Someone planned a move for the child while the form was open: it is called off before the child moves.
  if (error.hint === "move_is_planned") return words.planned;
  if (error.code === "42501") return words.notAllowed;
  console.error("[section-move] the move or its plan failed:", error);
  return words.tryAgain;
}

export async function moveToSection(
  slug: string,
  /** `plan` is true when the screen offered to plan the move ("Plan move") rather than make it. */
  input: { studentId: string; toSectionId: string; firstDay: string; rollNo: string; plan?: boolean },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(input?.studentId)) return { ok: false, error: words.notPlaced };
  const today = todayInIndia();
  const problem = moveProblem({ firstDay: input.firstDay, toSectionId: input.toSectionId, rollNo: input.rollNo }, today);
  if (problem) return { ok: false, error: words[problem] };
  // The day planned for became today while the form was open: never make at once a move the screen called a plan.
  if (input.plan && input.firstDay <= today) return { ok: false, error: words.dayTurned };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "try_again" ? words.tryAgain : words.notAllowed };
  if (!can(gate.actor, "pupils.place")) return { ok: false, error: words.notAllowed };
  const { supabase, schoolId } = gate.actor;
  const studentId = input.studentId.toLowerCase();
  const toSectionId = input.toSectionId.toLowerCase();

  // The child's place today, in the school of the address: a child of the school who is not archived.
  const [child, placeRead] = await Promise.all([
    supabase.from("students").select("id").eq("id", studentId).eq("school_id", schoolId).is("archived_at", null).maybeSingle(),
    supabase
      .from("enrollments")
      .select("id, section_id, session_id, valid_from, valid_to, sections(class_level_id)")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("valid_from", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (child.error) return { ok: false, error: refusal(child.error) };
  if (placeRead.error) return { ok: false, error: refusal(placeRead.error) };
  const place = placeRead.data;
  if (!child.data || !place) return { ok: false, error: words.notPlaced };
  if (place.valid_to !== null) return { ok: false, error: words.dated };

  // The new Section: another Section of the same Class and session, and the session's last day.
  const { data: to, error: toError } = await supabase
    .from("sections")
    .select("id, class_level_id, session_id, academic_sessions(ends_on)")
    .eq("id", toSectionId)
    .eq("school_id", schoolId)
    .maybeSingle();
  if (toError) return { ok: false, error: refusal(toError) };
  if (!to || to.id === place.section_id || to.session_id !== place.session_id || to.class_level_id !== place.sections?.class_level_id) {
    return { ok: false, error: words.sameClass };
  }
  if (input.firstDay <= place.valid_from) return { ok: false, error: words.tooEarly };
  const endsOn = to.academic_sessions?.ends_on;
  if (endsOn && input.firstDay > endsOn) return { ok: false, error: words.afterSession };

  // Both Sections within the person's reach for placing children, as the table rule on places asks.
  const { data: scope, error: scopeError } = await supabase.rpc("sections_in_scope_list", { p_code: "pupils.place" });
  if (scopeError) return { ok: false, error: refusal(scopeError) };
  if (!scope?.includes(place.section_id) || !scope.includes(to.id)) return { ok: false, error: words.notAllowed };

  const rollNo = cleanRollNo(input.rollNo);
  const args = { p_enrollment_id: place.id, p_to_section_id: to.id, p_on: input.firstDay, ...(rollNo ? { p_roll_no: rollNo } : {}) };
  // The form is not offered while a plan waits, so one found here was saved after the page opened: keep it.
  if (input.firstDay > today) {
    const waiting = await supabase
      .from("section_move_plans")
      .select("id")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .eq("status", "waiting")
      .maybeSingle();
    if (waiting.error) return { ok: false, error: refusal(waiting.error) };
    if (waiting.data) return { ok: false, error: words.planned };
  }
  // From today the move is made now; for a later day it is planned, and Rahat makes it on its day.
  const { error } = input.firstDay > today ? await supabase.rpc("plan_section_move", args) : await supabase.rpc("move_student", args);
  if (error) return { ok: false, error: refusal(error) };
  revalidatePath(`/${slug}/students/${studentId}`);
  return { ok: true };
}

/**
 * Calling off a move planned for a later day, before Rahat makes it. The
 * database decides who may (call_off_section_move(): whoever places children
 * in both Sections, as for planning it) and refuses a plan already made or
 * called off. The child stays where they are; the plan is kept, called off.
 */
export async function callOffMove(slug: string, input: { studentId: string; planId: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(input?.studentId) || !isUuid(input?.planId)) return { ok: false, error: words.settled };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "try_again" ? words.tryAgain : words.notAllowed };
  if (!can(gate.actor, "pupils.place")) return { ok: false, error: words.notAllowed };
  const { error } = await gate.actor.supabase.rpc("call_off_section_move", { p_plan_id: input.planId.toLowerCase() });
  if (error) return { ok: false, error: refusal(error) };
  revalidatePath(`/${slug}/students/${input.studentId.toLowerCase()}`);
  return { ok: true };
}
