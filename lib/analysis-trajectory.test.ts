import { describe, it, expect } from "vitest";
import {
  getStudentTrajectory,
  getAttendanceSummary,
  computeTrend,
  type AssessmentLike,
  type MarkLike,
  type AttendanceLike,
  type TrajectoryRow,
} from "./analysis-trajectory";

// Test helpers — keep the individual cases readable.

const a = (
  id: string,
  name: string,
  conducted_on: string | null,
  max_marks: number,
  opts: { archived_at?: string | null; created_at?: string } = {},
): AssessmentLike => ({
  id,
  name,
  conducted_on,
  max_marks,
  created_at: opts.created_at ?? "2026-04-01T00:00:00Z",
  archived_at: opts.archived_at ?? null,
});

const submitted = (
  assessment_id: string,
  student_id: string,
  obtained_marks: number,
): MarkLike => ({
  assessment_id,
  student_id,
  obtained_marks,
  status: "submitted",
});

const absent = (assessment_id: string, student_id: string): MarkLike => ({
  assessment_id,
  student_id,
  obtained_marks: null,
  status: "absent",
});

const att = (
  day: string,
  status: string,
  student_id: string = "s1",
): AttendanceLike => ({
  day,
  status,
  student_id,
});

describe("getStudentTrajectory", () => {
  it("returns an empty array when there are no assessments", () => {
    expect(getStudentTrajectory([], [], "s1")).toEqual([]);
  });

  it("sorts assessments chronologically by conducted_on", () => {
    const assessments = [
      a("a3", "PT3", "2026-05-15", 50),
      a("a1", "PT1", "2026-04-01", 50),
      a("a2", "PT2", "2026-05-01", 50),
    ];
    const rows = getStudentTrajectory(assessments, [], "s1");
    expect(rows.map((r) => r.name)).toEqual(["PT1", "PT2", "PT3"]);
  });

  it("falls back to created_at when conducted_on is null", () => {
    const assessments = [
      a("a2", "Later", null, 50, { created_at: "2026-05-01T00:00:00Z" }),
      a("a1", "Earlier", null, 50, { created_at: "2026-04-01T00:00:00Z" }),
    ];
    const rows = getStudentTrajectory(assessments, [], "s1");
    expect(rows.map((r) => r.name)).toEqual(["Earlier", "Later"]);
  });

  it("filters out archived assessments", () => {
    const assessments = [
      a("a1", "Active", "2026-04-01", 50),
      a("a2", "Archived", "2026-05-01", 50, {
        archived_at: "2026-05-02T00:00:00Z",
      }),
    ];
    const rows = getStudentTrajectory(assessments, [], "s1");
    expect(rows.map((r) => r.name)).toEqual(["Active"]);
  });

  it("computes class average as a percent of max_marks", () => {
    const assessments = [a("a1", "PT1", "2026-04-01", 50)];
    const marks = [
      submitted("a1", "s1", 40),
      submitted("a1", "s2", 30),
      submitted("a1", "s3", 20),
      submitted("a1", "s4", 10),
    ];
    // Mean = 25, max = 50, classAvg = 50%
    const rows = getStudentTrajectory(assessments, marks, "s1");
    expect(rows[0]!.classAvg).toBe(50);
    expect(rows[0]!.total).toBe(4);
  });

  it("ranks using competition convention (90, 90, 85, 80 → 1, 1, 3, 4)", () => {
    const assessments = [a("a1", "PT1", "2026-04-01", 100)];
    const marks = [
      submitted("a1", "s1", 90),
      submitted("a1", "s2", 90),
      submitted("a1", "s3", 85),
      submitted("a1", "s4", 80),
    ];
    const top = getStudentTrajectory(assessments, marks, "s1")[0]!;
    const tied = getStudentTrajectory(assessments, marks, "s2")[0]!;
    const third = getStudentTrajectory(assessments, marks, "s3")[0]!;
    const fourth = getStudentTrajectory(assessments, marks, "s4")[0]!;
    expect(top.rank).toBe(1);
    expect(tied.rank).toBe(1);
    expect(third.rank).toBe(3);
    expect(fourth.rank).toBe(4);
  });

  it("ranks only against submitted marks (absent peers are excluded from total)", () => {
    const assessments = [a("a1", "PT1", "2026-04-01", 100)];
    const marks = [
      submitted("a1", "s1", 80),
      submitted("a1", "s2", 70),
      submitted("a1", "s3", 60),
      submitted("a1", "s4", 50),
      absent("a1", "s5"),
    ];
    const row = getStudentTrajectory(assessments, marks, "s2")[0]!;
    expect(row.rank).toBe(2);
    expect(row.total).toBe(4);
  });

  it("returns null score, percent, and rank when the student was absent", () => {
    const assessments = [a("a1", "PT1", "2026-04-01", 50)];
    const marks = [submitted("a1", "s2", 40), absent("a1", "s1")];
    const row = getStudentTrajectory(assessments, marks, "s1")[0]!;
    expect(row.status).toBe("absent");
    expect(row.score).toBeNull();
    expect(row.percent).toBeNull();
    expect(row.rank).toBeNull();
  });

  it("returns pending status when the student has no mark row at all", () => {
    const assessments = [a("a1", "PT1", "2026-04-01", 50)];
    const marks = [submitted("a1", "s2", 40)];
    const row = getStudentTrajectory(assessments, marks, "s1")[0]!;
    expect(row.status).toBe("pending");
    expect(row.score).toBeNull();
    expect(row.percent).toBeNull();
    expect(row.rank).toBeNull();
  });

  it("returns null classAvg when nobody has submitted yet", () => {
    const assessments = [a("a1", "PT1", "2026-04-01", 50)];
    const rows = getStudentTrajectory(assessments, [], "s1");
    expect(rows[0]!.classAvg).toBeNull();
    expect(rows[0]!.total).toBe(0);
  });

  it("rounds percent to one decimal", () => {
    const assessments = [a("a1", "PT1", "2026-04-01", 30)];
    const marks = [submitted("a1", "s1", 20)];
    const row = getStudentTrajectory(assessments, marks, "s1")[0]!;
    expect(row.percent).toBe(66.7);
  });
});

describe("getStudentTrajectory — numeric columns delivered as strings", () => {
  // PostgREST returns numeric(6,2) (obtained_marks, max_marks) as STRINGS even
  // though the TS types say number. These build rows that mirror the runtime
  // reality and lock the regression: pre-fix, summing strings produced a NaN
  // class average and `>` compared lexicographically ("9" > "45") so ranks were
  // wrong on the student profile page.
  const sStr = (
    assessment_id: string,
    student_id: string,
    obtained_marks: string,
  ): MarkLike =>
    ({
      assessment_id,
      student_id,
      obtained_marks,
      status: "submitted",
    }) as unknown as MarkLike;

  const aStr = (id: string, max_marks: string): AssessmentLike =>
    ({
      id,
      name: id,
      conducted_on: "2026-04-01",
      created_at: "2026-04-01T00:00:00Z",
      max_marks,
      archived_at: null,
    }) as unknown as AssessmentLike;

  it("computes a real class average (not NaN) from string marks", () => {
    const rows = getStudentTrajectory(
      [aStr("a1", "50")],
      [
        sStr("a1", "s1", "40"),
        sStr("a1", "s2", "30"),
        sStr("a1", "s3", "20"),
        sStr("a1", "s4", "10"),
      ],
      "s1",
    );
    // mean = 25, max = 50 → 50%. Pre-fix this concatenated to a NaN/garbage value.
    expect(rows[0]!.classAvg).toBe(50);
    expect(Number.isNaN(rows[0]!.classAvg)).toBe(false);
  });

  it("ranks numerically, not lexicographically, from string marks", () => {
    const assessments = [aStr("a1", "100")];
    const marks = [
      sStr("a1", "s1", "9"),
      sStr("a1", "s2", "45"),
      sStr("a1", "s3", "80"),
    ];
    const s1 = getStudentTrajectory(assessments, marks, "s1")[0]!;
    const s2 = getStudentTrajectory(assessments, marks, "s2")[0]!;
    const s3 = getStudentTrajectory(assessments, marks, "s3")[0]!;
    // Numeric ranks: 80 → 1, 45 → 2, 9 → 3.
    // Pre-fix (string compare) wrongly produced 1, 3, 2 — "9" sorted above "45".
    expect(s3.rank).toBe(1);
    expect(s2.rank).toBe(2);
    expect(s1.rank).toBe(3);
    // score / percent / maxMarks come back as real numbers too.
    expect(s1.score).toBe(9);
    expect(s1.percent).toBe(9);
    expect(s1.maxMarks).toBe(100);
  });
});

describe("getAttendanceSummary", () => {
  it("returns zeros for a student with no attendance rows", () => {
    const s = getAttendanceSummary([], "s1");
    expect(s.totalDays).toBe(0);
    expect(s.present).toBe(0);
    expect(s.absent).toBe(0);
    expect(s.approvedLeave).toBe(0);
    expect(s.medicalLeave).toBe(0);
    expect(s.recentAbsences).toEqual([]);
  });

  it("counts each of the four statuses", () => {
    const rows = [
      att("2026-04-01", "present"),
      att("2026-04-02", "absent"),
      att("2026-04-03", "approved_leave"),
      att("2026-04-04", "medical_leave"),
      att("2026-04-05", "present"),
    ];
    const s = getAttendanceSummary(rows, "s1");
    expect(s.present).toBe(2);
    expect(s.absent).toBe(1);
    expect(s.approvedLeave).toBe(1);
    expect(s.medicalLeave).toBe(1);
    expect(s.totalDays).toBe(5);
  });

  it("recentAbsences excludes present days, sorted most recent first, capped at 5", () => {
    const rows = [
      att("2026-05-01", "absent"),
      att("2026-05-02", "approved_leave"),
      att("2026-05-03", "absent"),
      att("2026-05-04", "medical_leave"),
      att("2026-05-05", "absent"),
      att("2026-05-06", "absent"),
      att("2026-05-07", "present"),
    ];
    const s = getAttendanceSummary(rows, "s1");
    expect(s.recentAbsences.map((r) => r.day)).toEqual([
      "2026-05-06",
      "2026-05-05",
      "2026-05-04",
      "2026-05-03",
      "2026-05-02",
    ]);
  });

  it("only counts rows for the target student", () => {
    const rows = [
      att("2026-04-01", "present", "s1"),
      att("2026-04-01", "absent", "s2"),
      att("2026-04-02", "absent", "s1"),
    ];
    const s = getAttendanceSummary(rows, "s1");
    expect(s.present).toBe(1);
    expect(s.absent).toBe(1);
    expect(s.totalDays).toBe(2);
  });

  it("ignores unknown status codes defensively", () => {
    const rows = [
      att("2026-04-01", "present"),
      att("2026-04-02", "unknown_code"),
    ];
    const s = getAttendanceSummary(rows, "s1");
    expect(s.present).toBe(1);
    expect(s.totalDays).toBe(1);
  });
});

describe("computeTrend", () => {
  const row = (
    name: string,
    percent: number | null,
    classAvg: number | null,
    status: TrajectoryRow["status"] = "submitted",
  ): TrajectoryRow => ({
    assessmentId: name,
    name,
    date: null,
    maxMarks: 100,
    score: percent,
    percent,
    status,
    classAvg,
    rank: null,
    total: 0,
  });

  it("returns stable when fewer than 3 submitted assessments", () => {
    expect(computeTrend([])).toBe("stable");
    expect(computeTrend([row("a", 60, 50)])).toBe("stable");
    expect(computeTrend([row("a", 60, 50), row("b", 70, 55)])).toBe("stable");
  });

  it("returns improving when last 3 are strictly above both own avg and class avg", () => {
    // Own all-time avg = (40+70+75+80)/4 = 66.25. Last 3 = 70, 75, 80 — all above
    // 66.25 and above each row's class avg.
    const rows = [
      row("a", 40, 50),
      row("b", 70, 55),
      row("c", 75, 60),
      row("d", 80, 65),
    ];
    expect(computeTrend(rows)).toBe("improving");
  });

  it("returns declining when last 3 are strictly below both own avg and class avg", () => {
    // Own avg = (80+50+45+40)/4 = 53.75. Last 3 = 50, 45, 40 — all below 53.75
    // and below each row's class avg.
    const rows = [
      row("a", 80, 50),
      row("b", 50, 60),
      row("c", 45, 60),
      row("d", 40, 55),
    ];
    expect(computeTrend(rows)).toBe("declining");
  });

  it("returns stable when one of the last 3 ties the own average (not strictly above)", () => {
    // Own avg = (40+65+75+80)/4 = 65. Last 3 = 65, 75, 80 — 65 is not strictly
    // above 65, so improving must not fire.
    const rows = [
      row("a", 40, 50),
      row("b", 65, 55),
      row("c", 75, 60),
      row("d", 80, 65),
    ];
    expect(computeTrend(rows)).toBe("stable");
  });

  it("returns stable when last 3 beat own avg but one is below class avg", () => {
    const rows = [
      row("a", 50, 50),
      row("b", 70, 50),
      row("c", 75, 80),
      row("d", 80, 70),
    ];
    expect(computeTrend(rows)).toBe("stable");
  });

  it("excludes a NaN row fed through getStudentTrajectory instead of propagating it", () => {
    // A mark that is neither null nor a real number (a corrupt numeric, a bad
    // coercion upstream) reaches computeTrend as a submitted row whose percent
    // and classAvg are both NaN. Pre-fix the `!== null` filter kept it, one NaN
    // poisoned allTimeAvg, every comparison went false, and a genuinely
    // improving student read as "stable" — a wrong answer told confidently.
    const assessments = [
      a("a0", "Corrupt", "2026-03-01", 100),
      a("a1", "PT1", "2026-04-01", 100),
      a("a2", "PT2", "2026-04-15", 100),
      a("a3", "PT3", "2026-05-01", 100),
      a("a4", "PT4", "2026-05-15", 100),
    ];
    const marks = [
      submitted("a0", "s1", NaN),
      submitted("a0", "s2", 60),
      submitted("a1", "s1", 40),
      submitted("a1", "s2", 60),
      submitted("a2", "s1", 70),
      submitted("a2", "s2", 40),
      submitted("a3", "s1", 75),
      submitted("a3", "s2", 45),
      submitted("a4", "s1", 80),
      submitted("a4", "s2", 50),
    ];

    const rows = getStudentTrajectory(assessments, marks, "s1");
    // The NaN survives the trajectory itself — that path is unchanged.
    expect(rows[0]!.status).toBe("submitted");
    expect(Number.isNaN(rows[0]!.percent)).toBe(true);
    expect(Number.isNaN(rows[0]!.classAvg)).toBe(true);

    // computeTrend drops it, leaving 40, 70, 75, 80 against class averages
    // 50, 55, 60, 65 — own avg 66.25, last three all strictly above both.
    expect(computeTrend(rows)).toBe("improving");
  });

  it("ignores absent and pending rows when computing trend", () => {
    const rows = [
      row("a", null, null, "absent"),
      row("b", 40, 50),
      row("c", 70, 55),
      row("d", 75, 60),
      row("e", 80, 65),
      row("f", null, null, "pending"),
    ];
    // Submitted-only sequence is 40, 70, 75, 80 — same as the improving test.
    expect(computeTrend(rows)).toBe("improving");
  });
});
