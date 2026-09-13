"use server";

import { createClient } from "@/lib/supabase/server";
import { currentSchoolId } from "@/lib/supabase/access";
import {
  buildMarksCSV,
  sanitizeFilename,
  type MarksExportRow,
} from "@/lib/csv";
import { buildMarksXLSX } from "@/lib/xlsx";

export type ExportFormat = "csv" | "xlsx";

export type ExportMarksResult =
  | { ok: true; format: "csv"; filename: string; csv: string }
  | { ok: true; format: "xlsx"; filename: string; base64: string }
  | { ok: false; error: string };

/**
 * Build an export of all students + their marks for one assessment, in the
 * requested format. Includes "not entered" rows so the file always reflects
 * the full roster (useful as a fill-in template even before any marks are
 * recorded).
 *
 * CSV is for portal upload (machine-readable, every school portal accepts).
 * XLSX is for human consumption (column widths, bold header, frozen row,
 * type-safe leading-zero roll numbers).
 *
 * Auth: re-reads the user, scopes every query by school_id. RLS would
 * also catch cross-school reads, but the explicit filter mirrors the
 * convention used elsewhere in the actions layer.
 *
 * Wire format: CSV is returned as a string; XLSX is returned as base64
 * (server actions cleanly serialize strings; binary takes a small encoding
 * tax but keeps the action's public shape simple).
 */
export async function exportMarks(
  classId: string,
  assessmentId: string,
  format: ExportFormat,
): Promise<ExportMarksResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const schoolId = await currentSchoolId();
  if (!schoolId) return { ok: false, error: "Sign in again." };

  const [classRes, assessmentRes, studentsRes, marksRes] = await Promise.all([
    supabase
      .from("classes")
      .select("name")
      .eq("id", classId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    supabase
      .from("assessments")
      .select("name, max_marks")
      .eq("id", assessmentId)
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    supabase
      .from("class_roster")
      .select("id, roll_no, admission_no, full_name, position")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .is("archived_at", null)
      .order("position", { ascending: true }),
    supabase
      .from("marks")
      .select("student_id, obtained_marks, status")
      .eq("assessment_id", assessmentId)
      .eq("school_id", schoolId),
  ]);

  // Surface real query failures instead of treating a DB error as "no rows"
  // (which silently produced an incomplete file). Check errors before the
  // not-found checks so a failed query isn't misreported as "not found".
  if (
    classRes.error ||
    assessmentRes.error ||
    studentsRes.error ||
    marksRes.error
  ) {
    console.error(
      "[exports] query failed:",
      classRes.error ?? assessmentRes.error ?? studentsRes.error ?? marksRes.error,
    );
    return {
      ok: false,
      error: "Couldn't load the data to export. Try again in a moment.",
    };
  }

  if (!classRes.data) return { ok: false, error: "Class not found." };
  if (!assessmentRes.data) {
    return { ok: false, error: "Assessment not found." };
  }

  // numeric columns arrive from PostgREST as strings — coerce so "Out Of"
  // lands in the file as a number, not the string "50".
  const maxMarks = Number(assessmentRes.data.max_marks);

  const marksByStudent = new Map(
    (marksRes.data ?? []).map((m) => [m.student_id, m]),
  );

  // class_roster is a view (all columns nullable); coerce to the honest shape.
  const roster = (studentsRes.data ?? []) as Array<{
    id: string;
    roll_no: string | null;
    admission_no: string | null;
    full_name: string;
  }>;
  const rows: MarksExportRow[] = roster.map((s) => {
    const m = marksByStudent.get(s.id);
    if (!m) {
      return {
        roll_no: s.roll_no,
        admission_no: s.admission_no,
        full_name: s.full_name,
        obtained_marks: null,
        status: "not_entered" as const,
      };
    }
    if (m.status === "absent") {
      return {
        roll_no: s.roll_no,
        admission_no: s.admission_no,
        full_name: s.full_name,
        obtained_marks: null,
        status: "absent" as const,
      };
    }
    return {
      roll_no: s.roll_no,
      admission_no: s.admission_no,
      full_name: s.full_name,
      obtained_marks:
        m.obtained_marks !== null ? Number(m.obtained_marks) : null,
      status: "submitted" as const,
    };
  });

  // Filename pattern: "<class>-<assessment>.<ext>". Both fragments are
  // sanitized to ASCII; if either ends up empty (e.g., Devanagari-only),
  // fall back to a stable default.
  const classFragment = sanitizeFilename(classRes.data.name) || "class";
  const assessmentFragment =
    sanitizeFilename(assessmentRes.data.name) || "assessment";
  const baseFilename = `${classFragment}-${assessmentFragment}`;

  if (format === "csv") {
    const csv = buildMarksCSV(rows, maxMarks);
    return {
      ok: true,
      format: "csv",
      filename: `${baseFilename}.csv`,
      csv,
    };
  }

  // XLSX path
  try {
    const arrayBuffer = await buildMarksXLSX(rows, {
      className: classRes.data.name,
      assessmentName: assessmentRes.data.name,
      maxMarks,
    });
    return {
      ok: true,
      format: "xlsx",
      filename: `${baseFilename}.xlsx`,
      base64: Buffer.from(arrayBuffer).toString("base64"),
    };
  } catch (e) {
    console.error("[exports] XLSX build failed:", e);
    return {
      ok: false,
      error: "Couldn't build the Excel file. Try the CSV download instead.",
    };
  }
}
