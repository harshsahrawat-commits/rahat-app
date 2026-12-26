/**
 * An admission entered by mistake (#575; docs/admissions.md, "An admission
 * entered in error"). The office that accepted the wrong child, or admitted
 * the right child into the wrong Class, takes the admission back from the
 * child's record: enter_admission_in_error() (migration 20261120200000) ends
 * the place so that it never stood, marks the admission, hides the record
 * and gives its admission number back, and returns an accepted application
 * to the step it was accepted from. The family's records stay.
 *
 * It is for a fresh mistake: within ERROR_DAYS of the day the admission was
 * entered, or any time before the child's first day, and only while no
 * register and no mark holds the child. The database decides; the rules
 * here say the same in the browser, so the page offers it only while it can
 * work and a refusal arrives in plain words.
 *
 * Reads go through the signed-in person's own client, so row-level security
 * decides what comes back.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInIndia } from "@/lib/attendance/register";
import { addDays } from "@/lib/calendar/days";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";

type Db = SupabaseClient<Database>;

/** The note, as the database keeps it (student_admissions_error_note_check). */
export const ERROR_NOTE_MAX = 400;

/** How long after it was entered an admission can still be taken back, once the child's first day has come (c_days in enter_admission_in_error). */
export const ERROR_DAYS = 7;

/** The note on one line, tidied as the database wants it: null when empty, undefined when too long or not text. */
export function cleanErrorNote(note: unknown): string | null | undefined {
  if (note === null || note === undefined) return null;
  if (typeof note !== "string") return undefined;
  const tidy = note
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (tidy.length === 0) return null;
  return tidy.length <= ERROR_NOTE_MAX ? tidy : undefined;
}

export type OpenAdmission = {
  /** The day the admission was entered, in India. */
  enteredOn: string;
  /** The child's first day: their place's first day, or the day admitted while in no Section. */
  firstDay: string;
};

/**
 * Whether the clock still allows taking the admission back: seven days from
 * the day it was entered, or any time before the child's first day. A
 * register or a mark that holds the child is the database's to refuse.
 */
export function stillFresh(admission: OpenAdmission, today: string): boolean {
  return admission.firstDay > today || addDays(admission.enteredOn, ERROR_DAYS) >= today;
}

/** One of the child's places, as readAdmissionEntry reads them. */
export type PlaceDays = { valid_from: string; valid_to: string | null };

/**
 * Whether the child's places already have a history, which an admission
 * entered in error never undoes (admission_error_has_history in
 * enter_admission_in_error): a place with a last day (a move or a withdrawal)
 * or a second place (moved Section, or placed for next session too). Two
 * rows are enough to tell, so the record reads no more.
 */
export function placesHaveHistory(places: PlaceDays[]): boolean {
  return places.length > 1 || places.some((p) => p.valid_to !== null);
}

export type EnteredInError = {
  /** The day it was taken back, in India. */
  on: string;
  /** Who took it back, when they are still on the school's staff list. */
  by: string | null;
  note: string | null;
  /** The admission number the record held, given back to the school. */
  admissionNo: string | null;
};

export type AdmissionEntry = {
  /** The child's admission while it is open, for "Admitted by mistake?". */
  open: OpenAdmission | null;
  /** How the child's newest admission was taken back, when it was. */
  error: EnteredInError | null;
};

/**
 * The child's newest admission as the person may read it: when it was
 * entered and the child's first day while it is open, or how it was entered
 * in error. Nothing when they may read none, or the child was never admitted.
 */
export async function readAdmissionEntry(db: Db, r: { schoolId: string; studentId: string }): Promise<AdmissionEntry> {
  const [admission, place] = await Promise.all([
    db
      .from("student_admissions")
      .select(
        "admitted_on, left_on, created_at, entered_in_error_at, entered_in_error_note, entered_in_error_admission_no, staff!student_admissions_entered_in_error_by_fkey(full_name)",
      )
      .eq("school_id", r.schoolId)
      .eq("student_id", r.studentId)
      .order("admitted_on", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from("enrollments")
      .select("valid_from, valid_to")
      .eq("school_id", r.schoolId)
      .eq("student_id", r.studentId)
      .order("valid_from", { ascending: true })
      .limit(2),
  ]);
  const row = readData(admission);
  const places = readData(place) ?? [];
  if (!row) return { open: null, error: null };
  if (row.entered_in_error_at) {
    return {
      open: null,
      error: {
        on: todayInIndia(new Date(row.entered_in_error_at)),
        by: row.staff?.full_name ?? null,
        note: row.entered_in_error_note,
        admissionNo: row.entered_in_error_admission_no,
      },
    };
  }
  if (row.left_on !== null) return { open: null, error: null };
  // A child moved to another Section (even a move recorded ahead) or placed
  // twice is past taking back: the database refuses it, so nothing is offered.
  if (placesHaveHistory(places)) return { open: null, error: null };
  return {
    open: { enteredOn: todayInIndia(new Date(row.created_at)), firstDay: places[0]?.valid_from ?? row.admitted_on },
    error: null,
  };
}

/** How the application's history line begins when its admission was taken back (enter_admission_in_error). */
const TAKEN_BACK_NOTE = "Admission entered in error";

/**
 * The records an application's admission was taken back from, the newest
 * first (#906). The database clears the application's link to the child and a
 * signed-in person cannot read the ledger, but one transaction writes the
 * history line and marks the admission, so both hold the very same moment.
 * Only a take-back moves an application out of "accepted", so a note the
 * office typed itself is never read as one.
 */
export async function readTakenBackRecords(
  db: Db,
  r: { schoolId: string; steps: readonly { created_at: string; note: string | null; from_status: string | null }[] },
): Promise<string[]> {
  const taken = r.steps.filter((s) => s.from_status === "accepted" && s.note?.startsWith(TAKEN_BACK_NOTE)).map((s) => s.created_at);
  if (taken.length === 0) return [];
  const rows = readData(
    await db.from("student_admissions").select("student_id, entered_in_error_at").eq("school_id", r.schoolId).in("entered_in_error_at", taken),
  );
  return [...(rows ?? [])]
    .sort((a, b) => Date.parse(b.entered_in_error_at!) - Date.parse(a.entered_in_error_at!))
    .map((row) => row.student_id);
}
