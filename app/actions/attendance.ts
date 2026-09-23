"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { actorForAction, ownsClass, ownsStudentInClass } from "@/lib/supabase/access";
import { recordEvent } from "@/lib/events";
import { isValidISODate } from "@/lib/dates";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

export type AttendanceStatus =
  | "present"
  | "absent"
  | "approved_leave"
  | "medical_leave";

const VALID_ATTENDANCE_STATUSES: readonly AttendanceStatus[] = [
  "present",
  "absent",
  "approved_leave",
  "medical_leave",
];

export type MarkAttendanceInput = {
  classId: string;
  studentId: string;
  day: string; // YYYY-MM-DD
  status: AttendanceStatus;
  notes?: string | null;
};

/**
 * Upsert attendance for one student on one day. Schema's unique constraint
 * on (class_id, student_id, day) makes this a single-row touch.
 */
export async function markAttendance(
  input: MarkAttendanceInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  if (!isValidISODate(input.day)) {
    return { ok: false, error: "That date doesn't look right." };
  }

  // TS union is compile-time only — reject a forged status before it hits
  // the DB. The database refuses an unknown status too: the
  // `attendance_status_vocab` trigger (20260629160000_status_vocab.sql)
  // checks it against the `vocab` list, in place of the CHECK constraint
  // that 20260508104746_status_check_constraints.sql first added.
  if (!VALID_ATTENDANCE_STATUSES.includes(input.status)) {
    return { ok: false, error: "That status doesn't look right." };
  }

  // Notes are optional but length-capped to keep a single bad caller from
  // writing a multi-megabyte string into attendance.notes.
  if (input.notes && tooLong(input.notes.trim(), FIELD_LIMITS.notes)) {
    return { ok: false, error: "Those notes are too long." };
  }

  const actor = await actorForAction();
  if (!actor.ok) return actor;
  const schoolId = actor.schoolId;

  // Verify the student belongs to this school AND to this class before
  // writing. The database checks only the school: the composite foreign keys
  // (20260627120004_school_not_null_and_fk_guard.sql) require the class and
  // the student to be in the row's school. Whether the child is enrolled in
  // THIS class is checked only here, so a forged classId/studentId cannot
  // attach attendance to a child outside the class (step 5 of
  // docs/school-architecture.md moves that check into the database). The
  // guard returns the student's division so we stamp the child row with it.
  const student = await ownsStudentInClass(supabase, schoolId, input.studentId, input.classId);
  if (!student) {
    return { ok: false, error: "That student isn't in this class." };
  }

  const { data: upserted, error } = await supabase
    .from("attendance")
    .upsert(
      {
        class_id: input.classId,
        student_id: input.studentId,
        school_id: schoolId,
        division: student.division,
        day: input.day,
        status: input.status,
        notes: input.notes?.trim() || null,
      },
      {
        onConflict: "class_id,student_id,day",
      },
    )
    .select("id")
    .single();

  if (error) {
    console.error("[attendance] upsert failed:", error);
    return { ok: false, error: "Couldn't save. Try again in a moment." };
  }

  // Actor-attributed record of who set this day's status. On a change the DB
  // trigger also preserves the prior row as `attendance.superseded`.
  //
  // The payload carries `division` but NOT the `status` value. Attendance is
  // division-private, so the ledger must not hold the status as plaintext.
  // Nobody signed in can read the ledger back today (migration 20260801220000
  // removed the division-scoped read that 20260720120000 had added); `division`
  // is kept so any future read can be scoped the same way. The prior-value
  // audit is held by the log_entity_history trigger.
  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "attendance",
    entityId: upserted?.id ?? null,
    action: "attendance.recorded",
    payload: {
      class_id: input.classId,
      student_id: input.studentId,
      day: input.day,
      division: student.division,
    },
  });

  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * "Mark all present" — fills in present for students who don't yet have a
 * status set for this day. Students already marked absent / approved leave /
 * medical leave keep their prior status.
 *
 * Earlier the action upserted every student to "present" with
 * onConflict=update, which silently overwrote a teacher's prior absent
 * marks. Reading existing rows first costs one extra round-trip but
 * eliminates the data-loss path. The action is idempotent — tapping the
 * button twice on a fully-marked day is a no-op (count = 0).
 */
export async function markAllPresent(
  classId: string,
  day: string,
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  if (!isValidISODate(day)) {
    return { ok: false, error: "That date doesn't look right." };
  }

  const actor = await actorForAction();
  if (!actor.ok) return actor;
  const schoolId = actor.schoolId;

  // The class's division is stamped on every attendance row we write.
  const cls = await ownsClass(supabase, schoolId, classId);
  if (!cls) {
    return { ok: false, error: "That class no longer exists." };
  }

  const { data: students, error: studentsError } = await supabase
    .from("class_roster")
    .select("id")
    .eq("class_id", classId)
    .eq("school_id", schoolId)
    .is("archived_at", null);

  if (studentsError || !students) {
    console.error("[attendance] failed to load students:", studentsError);
    return { ok: false, error: "Couldn't load the roster." };
  }

  if (students.length === 0) {
    return { ok: false, error: "Add students before marking attendance." };
  }

  const { data: existing, error: existingError } = await supabase
    .from("attendance")
    .select("student_id")
    .eq("class_id", classId)
    .eq("school_id", schoolId)
    .eq("day", day);

  if (existingError) {
    console.error("[attendance] failed to load existing rows:", existingError);
    return { ok: false, error: "Couldn't save. Try again in a moment." };
  }

  const alreadyMarked = new Set((existing ?? []).map((r) => r.student_id));
  // class_roster is a view (all columns nullable); an enrolled student's id is present.
  const toMark = (students as Array<{ id: string }>).filter(
    (s) => !alreadyMarked.has(s.id),
  );

  if (toMark.length === 0) {
    return { ok: true, count: 0 };
  }

  const rows = toMark.map((s) => ({
    class_id: classId,
    student_id: s.id,
    school_id: schoolId,
    division: cls.division,
    day,
    status: "present" as AttendanceStatus,
    notes: null,
  }));

  // onConflict=ignore: even if a row appears between our read and write
  // (concurrent action call), don't clobber it. The filter already picked
  // out only-unmarked students, so this is just a race guard.
  const { error } = await supabase.from("attendance").upsert(rows, {
    onConflict: "class_id,student_id,day",
    ignoreDuplicates: true,
  });

  if (error) {
    console.error("[attendance] bulk upsert failed:", error);
    return { ok: false, error: "Couldn't save. Try again in a moment." };
  }

  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "class",
    entityId: classId,
    action: "attendance.bulk_present",
    payload: { class_id: classId, day, count: rows.length },
  });

  revalidatePath("/[school]", "layout");
  return { ok: true, count: rows.length };
}
