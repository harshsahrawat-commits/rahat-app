"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { ownsClass, currentActor } from "@/lib/supabase/access";
import { recordEvent } from "@/lib/events";
import type { TablesUpdate } from "@/lib/supabase/database.types";
import { isValidISODate } from "@/lib/dates";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

export type StudentInput = {
  full_name: string;
  roll_no?: string | null; // lives on the enrollment, not the student
  admission_no?: string | null;
  father_name?: string | null;
  mother_name?: string | null;
  date_of_birth?: string | null;
};

/**
 * Validate the trimmed length of every student text field. Returns null when
 * everything fits, or a microcopy error string for the first offending field.
 * Used by addStudent and updateStudent — bulkInsertStudents has its own
 * row-pointing variant.
 */
function checkStudentFieldLengths(input: {
  full_name?: string;
  roll_no?: string | null;
  admission_no?: string | null;
  father_name?: string | null;
  mother_name?: string | null;
}): string | null {
  if (
    input.full_name !== undefined &&
    tooLong(input.full_name.trim(), FIELD_LIMITS.fullName)
  ) {
    return "That name is too long.";
  }
  if (
    input.roll_no !== undefined &&
    input.roll_no !== null &&
    tooLong(input.roll_no.trim(), FIELD_LIMITS.rollNo)
  ) {
    return "That roll number is too long.";
  }
  if (
    input.admission_no !== undefined &&
    input.admission_no !== null &&
    tooLong(input.admission_no.trim(), FIELD_LIMITS.admissionNo)
  ) {
    return "That admission number is too long.";
  }
  if (
    input.father_name !== undefined &&
    input.father_name !== null &&
    tooLong(input.father_name.trim(), FIELD_LIMITS.fatherName)
  ) {
    return "That father's name is too long.";
  }
  if (
    input.mother_name !== undefined &&
    input.mother_name !== null &&
    tooLong(input.mother_name.trim(), FIELD_LIMITS.motherName)
  ) {
    return "That mother's name is too long.";
  }
  return null;
}

// Next free roll position within a class — now a per-ENROLLMENT concept. Count ALL
// enrollments (no valid_to filter) so a position is never reused after a move/leave,
// keeping the roster order stable; the unique(class_id, position) on enrollments
// backstops it.
async function nextPosition(
  supabase: Awaited<ReturnType<typeof createClient>>,
  classId: string,
): Promise<number> {
  const { data } = await supabase
    .from("enrollments")
    .select("position")
    .eq("class_id", classId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.position ?? 0) + 1;
}

// Postgres unique_violation. On the enrollments insert a 23505 means a concurrent
// add grabbed the same (class_id, position) first — recompute and retry once.
function isPositionConflict(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

export async function addStudent(
  classId: string,
  input: StudentInput,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const fullName = input.full_name.trim();
  if (!fullName) return { ok: false, error: "A name is required." };

  // Length caps on every text field. Action-layer only — schema is plain
  // text — so this is the primary defense against oversize writes.
  const lengthError = checkStudentFieldLengths(input);
  if (lengthError) return { ok: false, error: lengthError };

  // Manual entry: reject invalid DOB so the teacher can fix it. Without this,
  // Postgres rejects the row and we'd surface a generic "Couldn't add" error.
  if (input.date_of_birth && !isValidISODate(input.date_of_birth)) {
    return { ok: false, error: "That birth date doesn't look right." };
  }

  const actor = await currentActor();
  if (!actor) return { ok: false, error: "Sign in again." };
  const schoolId = actor.schoolId;

  // Verify the class belongs to this school before inserting. The composite-FK
  // migration enforces it at the DB; this gives a clean error instead of a
  // generic FK failure, and returns the class's division, which both the durable
  // student row and the enrollment denormalize.
  const cls = await ownsClass(supabase, schoolId, classId);
  if (!cls) {
    return { ok: false, error: "That class doesn't exist." };
  }

  // 1) Create the durable, class-less student record.
  const { data: student, error: studentError } = await supabase
    .from("students")
    .insert({
      school_id: schoolId,
      division: cls.division,
      full_name: fullName,
      admission_no: input.admission_no?.trim() || null,
      father_name: input.father_name?.trim() || null,
      mother_name: input.mother_name?.trim() || null,
      date_of_birth: input.date_of_birth || null,
    })
    .select("id")
    .single();

  if (studentError || !student) {
    console.error("[students] insert failed:", studentError);
    return { ok: false, error: "Couldn't add the student. Try again." };
  }

  // 2) Enroll into the class (roll_no + position live here). Retry once on a
  // position race; on terminal failure compensate by removing the orphan student.
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const position = await nextPosition(supabase, classId);
    const { error: enrollError } = await supabase.from("enrollments").insert({
      school_id: schoolId,
      student_id: student.id,
      class_id: classId,
      division: cls.division,
      roll_no: input.roll_no?.trim() || null,
      position,
    });

    if (!enrollError) {
      await recordEvent(supabase, {
        schoolId,
        actorId: actor.staffId,
        entityType: "student",
        entityId: student.id,
        action: "student.created",
        payload: { class_id: classId, full_name: fullName },
      });
      revalidatePath("/[school]", "layout");
      return { ok: true, id: student.id };
    }
    lastError = enrollError;
    if (!isPositionConflict(enrollError)) break;
  }

  // Compensate: the student was created but never enrolled.
  await supabase.from("students").delete().eq("id", student.id).eq("school_id", schoolId);
  console.error("[students] enrollment failed:", lastError);
  return { ok: false, error: "Couldn't add the student. Try again." };
}

// Cap on a single bulk import. The largest plausible school class is ~80
// students; 200 leaves headroom for combined-section classes. The action
// shouldn't trust the caller — `/api/parse-roster` is rate-limited per user
// (PR #7), but the action itself is reachable directly from a signed-in
// browser session, so the cap belongs here too.
const BULK_INSERT_MAX = 200;

export async function bulkInsertStudents(
  classId: string,
  students: StudentInput[],
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  if (students.length === 0) {
    return { ok: false, error: "No students to add." };
  }

  if (students.length > BULK_INSERT_MAX) {
    return {
      ok: false,
      error: `Too many at once. Split into batches of ${BULK_INSERT_MAX} or fewer.`,
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  // Per-row length sweep on the raw input. Row numbers are 1-indexed and
  // map back to whatever the caller has on screen. Stops at the first
  // offender — multi-error aggregation isn't worth the complexity here
  // since the import review UI already lets normal users fix overlong
  // fields visually before reaching this action. The cap defends against
  // direct API callers (devtools, stolen session) that bypass the UI.
  for (let i = 0; i < students.length; i++) {
    const s = students[i]!;
    const rowNum = i + 1;
    if (tooLong(s.full_name.trim(), FIELD_LIMITS.fullName)) {
      return { ok: false, error: `Row ${rowNum}: name is too long.` };
    }
    if (s.roll_no && tooLong(s.roll_no.trim(), FIELD_LIMITS.rollNo)) {
      return { ok: false, error: `Row ${rowNum}: roll number is too long.` };
    }
    if (
      s.admission_no &&
      tooLong(s.admission_no.trim(), FIELD_LIMITS.admissionNo)
    ) {
      return {
        ok: false,
        error: `Row ${rowNum}: admission number is too long.`,
      };
    }
    if (s.father_name && tooLong(s.father_name.trim(), FIELD_LIMITS.fatherName)) {
      return { ok: false, error: `Row ${rowNum}: father's name is too long.` };
    }
    if (s.mother_name && tooLong(s.mother_name.trim(), FIELD_LIMITS.motherName)) {
      return { ok: false, error: `Row ${rowNum}: mother's name is too long.` };
    }
  }

  // Server-side filter: drop rows with empty / whitespace-only names. The
  // client filters too, but the action shouldn't trust the caller.
  const cleaned = students
    .map((s) => ({ ...s, full_name: s.full_name.trim() }))
    .filter((s) => s.full_name.length > 0);

  if (cleaned.length === 0) {
    return { ok: false, error: "Every row needs a name." };
  }

  const actor = await currentActor();
  if (!actor) return { ok: false, error: "Sign in again." };
  const schoolId = actor.schoolId;

  // Verify the class belongs to this school before bulk-inserting (see
  // addStudent — same DB-FK-backed ownership guard). The guard returns the
  // class's division, mapped onto every imported row.
  const cls = await ownsClass(supabase, schoolId, classId);
  if (!cls) {
    return { ok: false, error: "That class doesn't exist." };
  }

  // One commit is now student + enrollment per row. We insert row by row so each
  // student's id pairs reliably with its roll_no (a multi-row insert's RETURNING
  // order is not guaranteed). DOBs are coerced to null rather than failing the
  // batch (the AI parser sometimes returns ambiguous formats). On any failure we
  // compensate by removing the students created so far (their enrollments cascade).
  const startPosition = await nextPosition(supabase, classId);
  const createdIds: string[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const s = cleaned[i]!;
    const { data: student, error: studentError } = await supabase
      .from("students")
      .insert({
        school_id: schoolId,
        division: cls.division,
        full_name: s.full_name,
        admission_no: s.admission_no?.trim() || null,
        father_name: s.father_name?.trim() || null,
        mother_name: s.mother_name?.trim() || null,
        date_of_birth:
          s.date_of_birth && isValidISODate(s.date_of_birth)
            ? s.date_of_birth
            : null,
      })
      .select("id")
      .single();

    if (studentError || !student) {
      await rollbackStudents(supabase, schoolId, createdIds);
      console.error("[students] bulk insert failed:", studentError);
      return { ok: false, error: "Couldn't import the roster. Try again." };
    }

    const { error: enrollError } = await supabase.from("enrollments").insert({
      school_id: schoolId,
      student_id: student.id,
      class_id: classId,
      division: cls.division,
      roll_no: s.roll_no?.trim() || null,
      position: startPosition + i,
    });

    if (enrollError) {
      await rollbackStudents(supabase, schoolId, [...createdIds, student.id]);
      console.error("[students] bulk enrollment failed:", enrollError);
      return { ok: false, error: "Couldn't import the roster. Try again." };
    }

    createdIds.push(student.id);
  }

  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "class",
    entityId: classId,
    action: "roster.imported",
    payload: { class_id: classId, count: createdIds.length },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, count: createdIds.length };
}

// Best-effort compensation when a bulk import fails partway: delete the students
// created so far. Their enrollments cascade via the composite FK.
async function rollbackStudents(
  supabase: Awaited<ReturnType<typeof createClient>>,
  schoolId: string,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  await supabase.from("students").delete().in("id", ids).eq("school_id", schoolId);
}

export async function updateStudent(
  studentId: string,
  classId: string,
  patch: Partial<StudentInput>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  // Validate DOB if present and non-empty. Same logic as addStudent — manual
  // edits should surface a clear error rather than dropping into the generic
  // "Couldn't save the change." path on Postgres rejection.
  if (patch.date_of_birth && !isValidISODate(patch.date_of_birth)) {
    return { ok: false, error: "That birth date doesn't look right." };
  }

  // Length caps on every text field present in the patch. Same helper as
  // addStudent so the cap policy stays in one place.
  const lengthError = checkStudentFieldLengths(patch);
  if (lengthError) return { ok: false, error: lengthError };

  // Identity fields live on the durable student; roll_no lives on the enrollment.
  const studentUpdate: TablesUpdate<"students"> = {};
  if (patch.full_name !== undefined) studentUpdate.full_name = patch.full_name.trim();
  if (patch.admission_no !== undefined) studentUpdate.admission_no = patch.admission_no?.trim() || null;
  if (patch.father_name !== undefined) studentUpdate.father_name = patch.father_name?.trim() || null;
  if (patch.mother_name !== undefined) studentUpdate.mother_name = patch.mother_name?.trim() || null;
  if (patch.date_of_birth !== undefined) studentUpdate.date_of_birth = patch.date_of_birth || null;
  const rollNoProvided = patch.roll_no !== undefined;

  if (Object.keys(studentUpdate).length === 0 && !rollNoProvided) return { ok: true };

  const actor = await currentActor();
  if (!actor) return { ok: false, error: "Sign in again." };
  const schoolId = actor.schoolId;

  // Identity update (if any) is the primary existence signal: a zero-row match
  // means the student is gone (gotcha #18; mirrors archiveStudent).
  if (Object.keys(studentUpdate).length > 0) {
    const { data, error } = await supabase
      .from("students")
      .update(studentUpdate)
      .eq("id", studentId)
      .eq("school_id", schoolId)
      .select("id");

    if (error) {
      console.error("[students] update failed:", error);
      return { ok: false, error: "Couldn't save the change." };
    }
    if (!data || data.length === 0) {
      return { ok: false, error: "That student no longer exists." };
    }
  }

  // roll_no lands on the active enrollment in this class.
  if (rollNoProvided) {
    const { data, error } = await supabase
      .from("enrollments")
      .update({ roll_no: patch.roll_no?.trim() || null })
      .eq("student_id", studentId)
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .is("valid_to", null)
      .select("id");

    if (error) {
      console.error("[students] roll_no update failed:", error);
      return { ok: false, error: "Couldn't save the change." };
    }
    // Zero rows means the active enrollment ended between page render and save
    // (transfer, archive, class change) — not an error in PostgREST, so without
    // this check the roll number vanishes under an "ok" (gotcha #18). The
    // identity update above has already persisted and is idempotent on retry,
    // so revalidate to make that part visible, then refuse. No event: the
    // student.updated `fields` list must never claim a roll_no that never
    // landed.
    if (!data || data.length === 0) {
      revalidatePath("/[school]", "layout");
      return {
        ok: false,
        error: "That enrollment has ended. Refresh and try again.",
      };
    }
  }

  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "student",
    entityId: studentId,
    action: "student.updated",
    payload: {
      fields: [...Object.keys(studentUpdate), ...(rollNoProvided ? ["roll_no"] : [])],
    },
  });

  revalidatePath("/[school]", "layout");
  return { ok: true };
}

export async function archiveStudent(
  studentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const actor = await currentActor();
  if (!actor) return { ok: false, error: "Sign in again." };
  const schoolId = actor.schoolId;

  const { data, error } = await supabase
    .from("students")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", studentId)
    .eq("school_id", schoolId)
    .select("id");

  if (error) {
    console.error("[students] archive failed:", error);
    return { ok: false, error: "Couldn't remove the student." };
  }
  // Zero rows matched (stale tab / already-removed / forged id) isn't an error
  // in PostgREST — surface it instead of reporting a phantom success.
  if (!data || data.length === 0) {
    return { ok: false, error: "That student no longer exists." };
  }

  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "student",
    entityId: studentId,
    action: "student.archived",
  });

  revalidatePath("/[school]", "layout");
  return { ok: true };
}

export async function restoreStudent(
  studentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const actor = await currentActor();
  if (!actor) return { ok: false, error: "Sign in again." };
  const schoolId = actor.schoolId;

  const { data, error } = await supabase
    .from("students")
    .update({ archived_at: null })
    .eq("id", studentId)
    .eq("school_id", schoolId)
    .select("id");

  if (error) {
    console.error("[students] restore failed:", error);
    return { ok: false, error: "Couldn't restore the student." };
  }
  // Zero rows matched means the student doesn't exist for this teacher — report
  // it rather than a phantom success while nothing was restored (gotcha #18;
  // mirrors archiveStudent).
  if (!data || data.length === 0) {
    return { ok: false, error: "That student no longer exists." };
  }

  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "student",
    entityId: studentId,
    action: "student.restored",
  });

  revalidatePath("/[school]", "layout");
  return { ok: true };
}
