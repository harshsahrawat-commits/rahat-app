"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { actorForAction, ownsStudentInClass } from "@/lib/supabase/access";
import { recordEvent } from "@/lib/events";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

export type MarkStatus = "submitted" | "absent";

const VALID_MARK_STATUSES: readonly MarkStatus[] = ["submitted", "absent"];

export type UpsertMarkInput = {
  assessmentId: string;
  studentId: string;
  classId: string; // for path invalidation
  obtainedMarks: number | null;
  status: MarkStatus;
  notes?: string | null;
};

/**
 * Upsert one student's mark for one assessment. The (assessment_id, student_id)
 * unique key in the schema means we PATCH-or-CREATE in a single round trip.
 *
 * Returns ok+row on success, ok=false+microcopy error on validation failure.
 */
export async function upsertMark(
  input: UpsertMarkInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  // The TS literal union is compile-time only. A direct caller (devtools,
  // stolen session) can pass an arbitrary string. The database refuses a
  // status that is not in the `vocab` list (the `marks_status_vocab` trigger,
  // 20260629160000_status_vocab.sql), but rejecting here keeps the analysis
  // page's `status === "submitted"` filter honest.
  if (!VALID_MARK_STATUSES.includes(input.status)) {
    return { ok: false, error: "That status doesn't look right." };
  }

  // Notes are optional but, when present, length-capped so a single bad
  // caller can't write a multi-megabyte string into marks.notes.
  if (input.notes && tooLong(input.notes.trim(), FIELD_LIMITS.notes)) {
    return { ok: false, error: "Those notes are too long." };
  }

  // Validate the number itself first (cheap, no DB): when status is
  // "submitted", obtainedMarks must be a real, non-negative number. For
  // "absent", obtainedMarks is ignored and stored as null.
  if (input.status === "submitted") {
    if (input.obtainedMarks === null || !Number.isFinite(input.obtainedMarks)) {
      return { ok: false, error: "Enter a number, or mark absent." };
    }
    if (input.obtainedMarks < 0) {
      return { ok: false, error: "Marks can't be negative." };
    }
  }

  const actor = await actorForAction();
  if (!actor.ok) return actor;
  const schoolId = actor.schoolId;

  // Ownership: the assessment AND the student must both belong to this school,
  // on BOTH the submitted and absent paths. Previously the absent path skipped
  // ownership entirely and neither path verified the student — so a forged
  // assessmentId/studentId could attach a mark to another tenant's records
  // (RLS only checks the row's own school_id). The database's composite
  // foreign keys (20260627120004_school_not_null_and_fk_guard.sql) check only
  // that the assessment and the student are in the mark's school; that the
  // child is enrolled in the assessment's class is checked only here (step 5
  // of docs/school-architecture.md moves it into the database). The
  // assessment row carries max_marks for the ceiling check and class_id so we
  // can verify enrollment against the assessment's ACTUAL class.
  const { data: assessment } = await supabase
    .from("assessments")
    .select("max_marks, class_id")
    .eq("id", input.assessmentId)
    .eq("school_id", schoolId)
    .maybeSingle();
  if (!assessment) {
    return { ok: false, error: "That assessment doesn't exist." };
  }
  // The student must be ACTIVELY ENROLLED in the assessment's class — not merely
  // a member of the school. `ownsStudent` (school membership) let a mark attach
  // to a transferred-out / non-enrolled student, which then skewed the class
  // analysis stats (that page reads marks by assessment_id with no roster join).
  // `ownsStudentInClass` checks an active enrollment (valid_to is null) and, like
  // markAttendance, keys off the assessment's real class_id rather than trusting
  // the caller-supplied input.classId. It returns the enrollment's division to
  // stamp on the mark row.
  const student = await ownsStudentInClass(
    supabase,
    schoolId,
    input.studentId,
    assessment.class_id,
  );
  if (!student) {
    return { ok: false, error: "That student isn't in this class." };
  }

  if (input.status === "submitted") {
    // numeric columns arrive from PostgREST as strings — coerce before compare.
    const maxMarks = Number(assessment.max_marks);
    if (input.obtainedMarks! > maxMarks) {
      return { ok: false, error: `Marks can't exceed ${maxMarks}.` };
    }
  }

  const { data: upserted, error } = await supabase
    .from("marks")
    .upsert(
      {
        assessment_id: input.assessmentId,
        student_id: input.studentId,
        school_id: schoolId,
        division: student.division,
        obtained_marks: input.status === "submitted" ? input.obtainedMarks : null,
        status: input.status,
        notes: input.notes?.trim() || null,
      },
      {
        // Conflict on (assessment_id, student_id) — see schema unique constraint.
        onConflict: "assessment_id,student_id",
      },
    )
    .select("id")
    .single();

  if (error) {
    console.error("[marks] upsert failed:", error);
    return { ok: false, error: "Couldn't save. Try again in a moment." };
  }

  // The actor-attributed "who entered/changed this mark" record. On a correction
  // the DB trigger (migration 20260628130000) also writes the prior value as
  // `mark.superseded`, so the before/after pair is preserved without a re-read.
  //
  // The payload carries `division` but NOT the sensitive value
  // (obtained_marks/status). Marks are division-private, so the ledger must not
  // hold them as plaintext. Nobody signed in can read the ledger back today
  // (migration 20260801220000 removed the division-scoped read that
  // 20260720120000 had added); `division` is kept so any future read can be
  // scoped the same way. The prior-value audit is held by the
  // log_entity_history trigger.
  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "mark",
    entityId: upserted?.id ?? null,
    action: "mark.recorded",
    payload: {
      assessment_id: input.assessmentId,
      student_id: input.studentId,
      division: student.division,
    },
  });

  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * Clear a student's mark — used when the teacher empties the input field.
 * Equivalent to deleting the row, which lets us distinguish "not entered yet"
 * from "explicitly absent".
 *
 * Zero rows deleted is intentionally treated as success: this is an idempotent
 * delete whose goal is "make sure no mark remains for this student/assessment".
 * If the row was already gone (cleared in another tab, never entered), the
 * end state on screen — an empty field — matches the database, so there is no
 * lie to surface. This is the one exception to the zero-rows rule (an update or
 * restore that matches no row gets no error from PostgREST, so the action must
 * check that a row came back, because zero rows means "didn't happen").
 */
export async function clearMark(
  assessmentId: string,
  studentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const actor = await actorForAction();
  if (!actor.ok) return actor;
  const schoolId = actor.schoolId;

  const { data: deleted, error } = await supabase
    .from("marks")
    .delete()
    .eq("assessment_id", assessmentId)
    .eq("student_id", studentId)
    .eq("school_id", schoolId)
    .select("id, division");

  if (error) {
    console.error("[marks] delete failed:", error);
    return { ok: false, error: "Couldn't clear. Try again." };
  }

  // Actor-attributed ledger record, mirroring upsertMark's `mark.recorded`.
  // Only when a row was actually deleted — the zero-rows path is a no-op
  // (nothing changed, so there is nothing to audit) and stays a success.
  // The DB history trigger separately preserves the deleted row's values.
  //
  // The payload carries `division` (read from the deleted row), like
  // upsertMark's event, and no academic value.
  if ((deleted ?? []).length > 0) {
    await recordEvent(supabase, {
      schoolId,
      actorId: actor.staffId,
      entityType: "mark",
      entityId: deleted![0]!.id ?? null,
      action: "mark.cleared",
      payload: {
        assessment_id: assessmentId,
        student_id: studentId,
        division: deleted![0]!.division ?? null,
      },
    });
  }

  revalidatePath("/[school]", "layout");
  return { ok: true };
}
