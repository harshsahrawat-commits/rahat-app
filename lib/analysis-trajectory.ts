/**
 * Per-student trajectory helpers. Consume already-fetched rows and return
 * derived shapes — no Supabase calls inside. Kept here so the profile page
 * server component composes them with its own queries, and so unit tests
 * can pin behavior (rank ties, absent gaps, trend thresholds) without React
 * or a database.
 *
 * Companion to lib/analysis.ts, which handles the per-assessment cut of the
 * same data. This file handles the per-student-across-assessments cut.
 */

// Input shapes — Pick-style subsets of the rows the page fetches. Decoupled
// from the Supabase generated types so callers can pass plain objects in
// tests without conjuring the full Row type.

export type AssessmentLike = {
  id: string;
  name: string;
  conducted_on: string | null;
  created_at: string;
  max_marks: number;
  archived_at: string | null;
};

export type MarkLike = {
  assessment_id: string;
  student_id: string;
  obtained_marks: number | null;
  status: string;
};

export type AttendanceLike = {
  day: string;
  status: string;
  student_id: string;
};

export type TrajectoryRow = {
  assessmentId: string;
  name: string;
  date: string | null;
  maxMarks: number;
  score: number | null;
  percent: number | null;
  status: "submitted" | "absent" | "pending";
  classAvg: number | null;
  rank: number | null;
  total: number;
};

export type AttendanceSummary = {
  totalDays: number;
  present: number;
  absent: number;
  approvedLeave: number;
  medicalLeave: number;
  recentAbsences: Array<{
    day: string;
    status: "absent" | "approved_leave" | "medical_leave";
  }>;
};

export type Trend = "improving" | "declining" | "stable";

/**
 * Coerce a Postgres `numeric` column to a JS number. Supabase/PostgREST deliver
 * `numeric` (obtained_marks, max_marks) as STRINGS, even though the generated
 * types label them `number`. Untreated, `acc + "45"` concatenates ("045"…) so
 * the class average comes out NaN/garbage, and `"9" > "45"` compares
 * lexicographically so ranks are wrong. Every numeric used in arithmetic or
 * comparison below goes through here. null/empty coerce to 0 (callers guard
 * non-null separately before this matters).
 */
function toNum(value: number | string | null): number {
  return Number(value ?? 0);
}

/**
 * Per-student row across all non-archived assessments for a class, sorted
 * chronologically (conducted_on, falling back to created_at). Each row carries
 * the student's score plus the class average and rank for that assessment so
 * the renderer can show context alongside the raw point.
 *
 * Rank uses competition convention (90, 90, 85, 80 → 1, 1, 3, 4) and ranks
 * only against submitted marks — absent peers don't change the rank order of
 * those who took the assessment.
 */
export function getStudentTrajectory(
  assessments: AssessmentLike[],
  classMarks: MarkLike[],
  studentId: string,
): TrajectoryRow[] {
  const active = assessments.filter((a) => a.archived_at === null);

  const sorted = [...active].sort((a, b) => {
    const da = a.conducted_on ?? a.created_at;
    const db = b.conducted_on ?? b.created_at;
    return da < db ? -1 : da > db ? 1 : 0;
  });

  return sorted.map((a) => {
    const forThis = classMarks.filter((m) => m.assessment_id === a.id);
    const submitted = forThis.filter(
      (m) => m.status === "submitted" && m.obtained_marks !== null,
    );

    // numeric columns arrive as strings from PostgREST — coerce before math.
    const maxMarks = toNum(a.max_marks);

    let classAvg: number | null = null;
    if (submitted.length > 0 && maxMarks > 0) {
      const sumMarks = submitted.reduce(
        (acc, m) => acc + toNum(m.obtained_marks),
        0,
      );
      const meanMarks = sumMarks / submitted.length;
      classAvg = Math.round((meanMarks / maxMarks) * 1000) / 10;
    }

    const studentMark = forThis.find((m) => m.student_id === studentId);

    let score: number | null = null;
    let percent: number | null = null;
    let rank: number | null = null;
    let status: TrajectoryRow["status"] = "pending";

    if (studentMark) {
      if (studentMark.status === "absent") {
        status = "absent";
      } else if (
        studentMark.status === "submitted" &&
        studentMark.obtained_marks !== null
      ) {
        status = "submitted";
        score = toNum(studentMark.obtained_marks);
        percent =
          maxMarks > 0 ? Math.round((score / maxMarks) * 1000) / 10 : null;
        // Competition rank: count strictly higher scorers, add 1.
        rank =
          submitted.filter((m) => toNum(m.obtained_marks) > score!).length + 1;
      }
    }

    return {
      assessmentId: a.id,
      name: a.name,
      date: a.conducted_on,
      maxMarks,
      score,
      percent,
      status,
      classAvg,
      rank,
      total: submitted.length,
    };
  });
}

/**
 * Roll up a student's attendance rows into counts plus the last 5 absences
 * or leaves (most recent first). Statuses are the four codes from PR #20:
 * present, absent, approved_leave, medical_leave. Unknown codes are ignored
 * defensively.
 */
export function getAttendanceSummary(
  rows: AttendanceLike[],
  studentId: string,
): AttendanceSummary {
  const studentRows = rows.filter((r) => r.student_id === studentId);

  let present = 0;
  let absent = 0;
  let approvedLeave = 0;
  let medicalLeave = 0;

  for (const r of studentRows) {
    if (r.status === "present") present += 1;
    else if (r.status === "absent") absent += 1;
    else if (r.status === "approved_leave") approvedLeave += 1;
    else if (r.status === "medical_leave") medicalLeave += 1;
  }

  const totalDays = present + absent + approvedLeave + medicalLeave;

  const recentAbsences = studentRows
    .filter(
      (r) =>
        r.status === "absent" ||
        r.status === "approved_leave" ||
        r.status === "medical_leave",
    )
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
    .slice(0, 5)
    .map((r) => ({
      day: r.day,
      status: r.status as "absent" | "approved_leave" | "medical_leave",
    }));

  return {
    totalDays,
    present,
    absent,
    approvedLeave,
    medicalLeave,
    recentAbsences,
  };
}

/**
 * Classify the student's recent direction. Conservative: needs three
 * consecutive submitted assessments that strictly beat the student's
 * all-time average AND the class average to fire "improving" (the mirror
 * for "declining"). Anything else is "stable" — the honest default that
 * doesn't over-react to a single dip.
 *
 * Absent and pending rows are excluded from both the all-time average and
 * the last-three window since they carry no comparable score.
 */
export function computeTrend(rows: TrajectoryRow[]): Trend {
  // `Number.isFinite`, not `!== null`: a NaN percent or classAvg is not a
  // comparable score, and one of them poisons `allTimeAvg` into NaN — every
  // `>` and `<` below then returns false and the trend silently reads
  // "stable". Both fields are computed above, so they are real numbers or
  // null here; neither arrives as a PostgREST numeric string.
  const submitted = rows.filter(
    (r) =>
      r.status === "submitted" &&
      Number.isFinite(r.percent) &&
      Number.isFinite(r.classAvg),
  );

  if (submitted.length < 3) return "stable";

  const allTimeAvg =
    submitted.reduce((acc, r) => acc + (r.percent ?? 0), 0) / submitted.length;

  const last3 = submitted.slice(-3);

  const allAboveSelf = last3.every((r) => (r.percent ?? 0) > allTimeAvg);
  const allAboveClass = last3.every((r) => (r.percent ?? 0) > (r.classAvg ?? 0));
  if (allAboveSelf && allAboveClass) return "improving";

  const allBelowSelf = last3.every((r) => (r.percent ?? 0) < allTimeAvg);
  const allBelowClass = last3.every((r) => (r.percent ?? 0) < (r.classAvg ?? 0));
  if (allBelowSelf && allBelowClass) return "declining";

  return "stable";
}
