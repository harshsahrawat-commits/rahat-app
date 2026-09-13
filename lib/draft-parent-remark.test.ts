import { describe, it, expect } from "vitest";
import {
  buildDraftInput,
  validateFacts,
  type DraftInput,
} from "./draft-parent-remark";
import type {
  AssessmentLike,
  AttendanceLike,
  MarkLike,
} from "./analysis-trajectory";

// ---- Test helpers (mirror analysis-trajectory.test.ts) -------------------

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

const baseStudent = { full_name: "Rohan Verma" };
const baseClass = { name: "Class 8 — A", subject: "Hindi" };

// ---- buildDraftInput ------------------------------------------------------

describe("buildDraftInput", () => {
  it("returns trend='insufficient_data' when fewer than 3 submitted assessments", () => {
    // Two assessments, both submitted — computeTrend would default to "stable",
    // but we override to "insufficient_data" so the system prompt can be honest
    // about the data not being enough to call a direction.
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [
        a("a1", "PT1", "2026-04-01", 50),
        a("a2", "PT2", "2026-05-01", 50),
      ],
      classMarks: [submitted("a1", "s1", 30), submitted("a2", "s1", 35)],
      attendance: [],
      studentId: "s1",
    });

    expect(input.trend).toBe("insufficient_data");
    expect(input.derived_facts.submitted_count).toBe(2);
  });

  it("pre-rounds percent and class_avg to integers so the model never sees decimals", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      // 33 / 50 = 66%, 25 / 50 = 50% — already integers
      // 28 / 50 = 56%, classmate 21 / 50 = 42% → class_avg = (28+21)/2/50 = 49% (already integer)
      assessments: [a("a1", "PT1", "2026-04-01", 50)],
      classMarks: [submitted("a1", "s1", 28), submitted("a1", "s2", 21)],
      attendance: [],
      studentId: "s1",
    });

    expect(input.trajectory[0]!.percent).toBe(56);
    expect(input.trajectory[0]!.class_avg).toBe(49);
    expect(Number.isInteger(input.trajectory[0]!.percent!)).toBe(true);
    expect(Number.isInteger(input.trajectory[0]!.class_avg!)).toBe(true);
  });

  it("filters archived assessments via getStudentTrajectory", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [
        a("a1", "PT1", "2026-04-01", 50),
        a("a2", "PT2-old", "2026-03-15", 50, {
          archived_at: "2026-04-01T00:00:00Z",
        }),
      ],
      classMarks: [submitted("a1", "s1", 30), submitted("a2", "s1", 20)],
      attendance: [],
      studentId: "s1",
    });

    expect(input.trajectory).toHaveLength(1);
    expect(input.trajectory[0]!.assessment_name).toBe("PT1");
  });

  it("returns pct_present=0 (not NaN) when total_days is 0", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [],
      classMarks: [],
      attendance: [],
      studentId: "s1",
    });

    expect(input.attendance.total_days).toBe(0);
    expect(input.attendance.pct_present).toBe(0);
  });

  it("populates most_recent_* from the last submitted assessment chronologically", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [
        a("a1", "PT1", "2026-04-01", 50),
        a("a2", "PT2", "2026-05-01", 50),
        a("a3", "PT3", "2026-06-01", 50),
      ],
      classMarks: [
        submitted("a1", "s1", 30),
        submitted("a2", "s1", 35),
        // PT3 is absent — most_recent_* should still point at PT2 (the last *submitted* row).
        absent("a3", "s1"),
      ],
      attendance: [],
      studentId: "s1",
    });

    expect(input.derived_facts.most_recent_assessment_name).toBe("PT2");
    expect(input.derived_facts.most_recent_score).toBe(35);
    expect(input.derived_facts.most_recent_percent).toBe(70);
  });

  it("counts above_class_avg only when both percent and class_avg are non-null", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [
        a("a1", "PT1", "2026-04-01", 50),
        a("a2", "PT2", "2026-05-01", 50),
      ],
      classMarks: [
        submitted("a1", "s1", 40), // 80%
        submitted("a1", "s2", 20), // class_avg = (40+20)/2/50 = 60%; s1 above
        submitted("a2", "s1", 25), // 50%
        submitted("a2", "s2", 30), // class_avg = (25+30)/2/50 = 55%; s1 below
      ],
      studentId: "s1",
      attendance: [],
    });

    expect(input.derived_facts.above_class_avg_count).toBe(1);
  });
});

// ---- derived_facts: most_improved_gap ------------------------------------

describe("most_improved_gap", () => {
  it("returns the largest positive consecutive jump between submitted percents", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [
        a("a1", "PT1", "2026-04-01", 50),
        a("a2", "PT2", "2026-05-01", 50),
        a("a3", "PT3", "2026-06-01", 50),
      ],
      classMarks: [
        submitted("a1", "s1", 20), // 40%
        submitted("a2", "s1", 25), // 50%, +10
        submitted("a3", "s1", 40), // 80%, +30 — largest
      ],
      studentId: "s1",
      attendance: [],
    });

    expect(input.derived_facts.most_improved_gap).toEqual({
      from_name: "PT2",
      to_name: "PT3",
      delta_pct: 30,
    });
  });

  it("returns null when there is no positive consecutive delta (declining)", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [
        a("a1", "PT1", "2026-04-01", 50),
        a("a2", "PT2", "2026-05-01", 50),
      ],
      classMarks: [submitted("a1", "s1", 40), submitted("a2", "s1", 30)],
      studentId: "s1",
      attendance: [],
    });

    expect(input.derived_facts.most_improved_gap).toBeNull();
  });

  it("returns null when fewer than 2 submitted assessments", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [a("a1", "PT1", "2026-04-01", 50)],
      classMarks: [submitted("a1", "s1", 30)],
      studentId: "s1",
      attendance: [],
    });

    expect(input.derived_facts.most_improved_gap).toBeNull();
  });

  it("derives delta_pct from the integer percents the model is shown (no off-by-one)", () => {
    // 327/500 = 65.4%, 393/500 = 78.6%. The model is shown the rounded
    // percents 65 and 79 (gap 14). Computing the delta from the raw decimals
    // would give round(78.6 - 65.4) = 13 — disagreeing with the visible ints.
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [
        a("a1", "PT1", "2026-04-01", 500),
        a("a2", "PT2", "2026-05-01", 500),
      ],
      classMarks: [submitted("a1", "s1", 327), submitted("a2", "s1", 393)],
      attendance: [],
      studentId: "s1",
    });

    expect(input.trajectory.map((r) => r.percent)).toEqual([65, 79]);
    expect(input.derived_facts.most_improved_gap).toEqual({
      from_name: "PT1",
      to_name: "PT2",
      delta_pct: 14,
    });
  });

  it("skips absent assessments — only consecutive *submitted* pairs count", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [
        a("a1", "PT1", "2026-04-01", 50),
        a("a2", "PT2", "2026-05-01", 50),
        a("a3", "PT3", "2026-06-01", 50),
      ],
      classMarks: [
        submitted("a1", "s1", 20), // 40%
        absent("a2", "s1"), // absent — should be skipped from consecutive-pair calc
        submitted("a3", "s1", 40), // 80%
      ],
      studentId: "s1",
      attendance: [],
    });

    // PT1 -> PT3 directly (absent PT2 skipped), delta = 80 - 40 = 40
    expect(input.derived_facts.most_improved_gap).toEqual({
      from_name: "PT1",
      to_name: "PT3",
      delta_pct: 40,
    });
  });
});

// ---- derived_facts: below_failing_line_count -----------------------------

describe("below_failing_line_count", () => {
  it("counts submitted assessments with percent < 33", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [
        a("a1", "PT1", "2026-04-01", 50),
        a("a2", "PT2", "2026-05-01", 50),
        a("a3", "PT3", "2026-06-01", 50),
      ],
      classMarks: [
        submitted("a1", "s1", 10), // 20% — below
        submitted("a2", "s1", 20), // 40% — above
        submitted("a3", "s1", 16), // 32% — below (boundary)
      ],
      studentId: "s1",
      attendance: [],
    });

    expect(input.derived_facts.below_failing_line_count).toBe(2);
  });

  it("excludes absent assessments from the failing count", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [
        a("a1", "PT1", "2026-04-01", 50),
        a("a2", "PT2", "2026-05-01", 50),
      ],
      classMarks: [
        absent("a1", "s1"), // not counted (absent ≠ failing)
        submitted("a2", "s1", 10), // 20% — counted
      ],
      studentId: "s1",
      attendance: [],
    });

    expect(input.derived_facts.below_failing_line_count).toBe(1);
  });
});

// ---- derived_facts: consecutive_absences ---------------------------------

describe("consecutive_absences_max_last_30", () => {
  it("finds the longest run of consecutive 'absent' days", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [],
      classMarks: [],
      attendance: [
        att("2026-05-01", "present"),
        att("2026-05-02", "absent"),
        att("2026-05-03", "absent"),
        att("2026-05-04", "absent"), // run of 3
        att("2026-05-05", "present"),
        att("2026-05-06", "absent"),
        att("2026-05-07", "absent"), // run of 2
      ],
      studentId: "s1",
    });

    expect(input.derived_facts.consecutive_absences_max_last_30).toBe(3);
  });

  it("does NOT count approved_leave or medical_leave as absences", () => {
    // The teacher cares about red-flag absences, not excused ones.
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [],
      classMarks: [],
      attendance: [
        att("2026-05-01", "absent"),
        att("2026-05-02", "approved_leave"), // breaks the absent run
        att("2026-05-03", "absent"),
        att("2026-05-04", "medical_leave"), // breaks the absent run
        att("2026-05-05", "absent"),
      ],
      studentId: "s1",
    });

    expect(input.derived_facts.consecutive_absences_max_last_30).toBe(1);
  });

  it("returns 0 when there are no absences at all", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [],
      classMarks: [],
      attendance: [
        att("2026-05-01", "present"),
        att("2026-05-02", "present"),
      ],
      studentId: "s1",
    });

    expect(input.derived_facts.consecutive_absences_max_last_30).toBe(0);
  });

  it("only looks at the most recent 30 marked days", () => {
    // 35 rows, all absent. Window is 30 → max run is 30, not 35.
    const rows: AttendanceLike[] = [];
    for (let i = 1; i <= 35; i++) {
      const day = `2026-04-${String(i).padStart(2, "0")}`;
      rows.push(att(day, "absent"));
    }

    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [],
      classMarks: [],
      attendance: rows,
      studentId: "s1",
    });

    expect(input.derived_facts.consecutive_absences_max_last_30).toBe(30);
  });

  it("filters by student_id — another student's absences don't contaminate the count", () => {
    const input = buildDraftInput({
      student: baseStudent,
      classRow: baseClass,
      assessments: [],
      classMarks: [],
      attendance: [
        att("2026-05-01", "absent", "s2"),
        att("2026-05-02", "absent", "s2"),
        att("2026-05-03", "absent", "s2"),
        att("2026-05-04", "present", "s1"),
      ],
      studentId: "s1",
    });

    expect(input.derived_facts.consecutive_absences_max_last_30).toBe(0);
  });
});

// ---- validateFacts -------------------------------------------------------

function inputWithNumbers(numbers: {
  scores?: number[];
  percents?: number[];
  classAvgs?: number[];
  ranks?: Array<{ position: number; out_of: number }>;
  maxMarks?: number[];
}): DraftInput {
  const trajectory = (numbers.scores ?? []).map((score, i) => ({
    assessment_name: `PT${i + 1}`,
    conducted_on: "2026-05-01",
    score,
    max_marks: numbers.maxMarks?.[i] ?? 50,
    percent: numbers.percents?.[i] ?? null,
    class_avg: numbers.classAvgs?.[i] ?? null,
    rank: numbers.ranks?.[i] ?? null,
    status: "submitted" as const,
  }));

  return {
    student: { full_name: "Rohan" },
    class_context: { name: "Class 8", subject: "Hindi" },
    trend: "improving",
    trajectory,
    attendance: {
      total_days: 100,
      present: 90,
      absent: 8,
      approved_leave: 1,
      medical_leave: 1,
      pct_present: 90,
    },
    derived_facts: {
      submitted_count: trajectory.length,
      above_class_avg_count: 0,
      most_recent_assessment_name: null,
      most_recent_score: null,
      most_recent_percent: null,
      most_improved_gap: null,
      below_failing_line_count: 0,
      consecutive_absences_max_last_30: 2,
    },
  };
}

describe("validateFacts", () => {
  it("passes when every integer in the remark appears in the input data", () => {
    const input = inputWithNumbers({
      scores: [40],
      percents: [80],
      classAvgs: [60],
    });
    const remark =
      "Rohan scored 40 in PT1, which is 80 percent — above the class average of 60.";

    expect(validateFacts(remark, input)).toEqual({ ok: true });
  });

  it("passes when the remark has no numbers at all (qualitative remark)", () => {
    const input = inputWithNumbers({});
    // Qualitative remark with no numeric claims — the model chose to be
    // descriptive. That's allowed.
    const remark =
      "Aanya has had only two graded assessments so far this term, so a trend would be early to call.";

    // "two" is a word, not a digit — the integer regex doesn't catch it.
    expect(validateFacts(remark, input)).toEqual({ ok: true });
  });

  it("fails when the remark mentions a number not present anywhere in the data", () => {
    const input = inputWithNumbers({
      scores: [40],
      percents: [80],
      classAvgs: [60],
    });
    // 99 is nowhere in the input — fabricated.
    const remark = "Rohan scored 99 percent on PT1, which is excellent.";

    const result = validateFacts(remark, input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain("99");
    }
  });

  it("allows attendance percentages from the attendance block", () => {
    const input = inputWithNumbers({});
    // attendance.pct_present = 90 (from inputWithNumbers default)
    const remark = "Rohan's attendance has been steady at 90 percent.";

    expect(validateFacts(remark, input)).toEqual({ ok: true });
  });

  it("allows derived_facts.most_improved_gap.delta_pct in the remark", () => {
    const input: DraftInput = {
      ...inputWithNumbers({ scores: [40] }),
      derived_facts: {
        submitted_count: 2,
        above_class_avg_count: 1,
        most_recent_assessment_name: "PT2",
        most_recent_score: 40,
        most_recent_percent: 80,
        most_improved_gap: {
          from_name: "PT1",
          to_name: "PT2",
          delta_pct: 15,
        },
        below_failing_line_count: 0,
        consecutive_absences_max_last_30: 0,
      },
    };
    // 15 is from derived_facts.most_improved_gap.delta_pct
    const remark = "Rohan's marks have climbed 15 points between PT1 and PT2.";

    expect(validateFacts(remark, input)).toEqual({ ok: true });
  });

  it("does not flag digits embedded inside identifiers like 'PT2' as inventing numbers", () => {
    // The regex uses word-boundary lookarounds so "PT2" doesn't surface "2"
    // as a standalone integer claim — assessment label suffixes are not
    // factual claims.
    const input = inputWithNumbers({ scores: [40], percents: [80] });
    const remark = "Rohan scored 40 in PT2 — that is 80 percent.";

    expect(validateFacts(remark, input)).toEqual({ ok: true });
  });

  // H1 — half-marks are numeric(6,2); the validator must handle decimals.
  it("passes when the remark cites a fractional score present in the data", () => {
    const input = inputWithNumbers({ scores: [17.5], maxMarks: [20] });
    const remark = "Rohan scored 17.5 out of 20 in PT1.";

    expect(validateFacts(remark, input)).toEqual({ ok: true });
  });

  it("rejects an invented decimal that is not in the data", () => {
    const input = inputWithNumbers({ scores: [17.5], maxMarks: [20] });
    // 18.5 is nowhere in the data — fabricated.
    const remark = "Rohan scored 18.5 out of 20 in PT1.";

    const result = validateFacts(remark, input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("18.5");
  });

  it("still rejects a number the model rounded itself (17 when the score is 17.5)", () => {
    // The remark must cite the real figure, not an approximation — the tight
    // epsilon means 17 does not match a stored 17.5.
    const input = inputWithNumbers({ scores: [17.5], maxMarks: [20] });
    const remark = "Rohan scored 17 out of 20 in PT1.";

    const result = validateFacts(remark, input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("17");
  });

  it("validates a standalone number at the end of a sentence (followed by a period)", () => {
    const input = inputWithNumbers({ scores: [40], classAvgs: [60] });
    const remark = "Rohan scored 40, above the class average of 60.";

    expect(validateFacts(remark, input)).toEqual({ ok: true });
  });

  // M2 — a bottom-half rank is harsh for a parent; the allowed set gates it
  // so a cited bottom-half rank is rejected and forces the retry/reject path.
  it("rejects a cited rank in the bottom half of the class", () => {
    const input = inputWithNumbers({
      scores: [40],
      ranks: [{ position: 35, out_of: 36 }],
    });
    const remark = "Rohan ranked 35 of 36 in the class.";

    const result = validateFacts(remark, input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("35");
  });

  it("allows a cited rank in the top half of the class", () => {
    const input = inputWithNumbers({
      scores: [40],
      ranks: [{ position: 3, out_of: 36 }],
    });
    const remark = "Rohan ranked third in the class of 36.";

    // "third" is a word; only 36 (out_of) and the absence of an invented
    // number need to pass.
    expect(validateFacts(remark, input)).toEqual({ ok: true });
  });

  // #23 — a bottom-half rank spelled as an ORDINAL WORD must be rejected, the
  // same way the digit form is. The digit net (collectAllowedNumbers) can't see
  // "thirtieth" and checkVoice's ordinal rule only catches digit ordinals.
  it("rejects a bottom-half rank cited as an ordinal word", () => {
    const input = inputWithNumbers({
      scores: [40],
      ranks: [{ position: 30, out_of: 36 }], // 30 > ceil(36/2)=18 → bottom half
    });
    const remark = "Rohan placed thirtieth out of 36 in the class this term.";

    const result = validateFacts(remark, input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("thirtieth");
  });

  it("rejects a compound bottom-half rank word with either hyphen or space", () => {
    const input = inputWithNumbers({
      scores: [40],
      ranks: [{ position: 21, out_of: 30 }], // 21 > ceil(30/2)=15 → bottom half
    });
    // Both the space and the hyphen spelling of the compound must be caught.
    for (const remark of [
      "Rohan came twenty first in the class of 30.",
      "Rohan came twenty-first in the class of 30.",
    ]) {
      const result = validateFacts(remark, input);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toContain("twenty-first");
    }
  });

  it("does not forbid unrelated prose ordinals even when a bottom-half rank exists", () => {
    const input = inputWithNumbers({
      scores: [40],
      ranks: [{ position: 30, out_of: 36 }], // forbids only "thirtieth"
    });
    // "second" is prose, not this student's bottom-half rank word — allowed.
    const remark = "Rohan's marks eased during the second half of the term.";

    expect(validateFacts(remark, input)).toEqual({ ok: true });
  });

  // #23 word-boundary — a forbidden rank word must NOT match at a cross-word
  // junction. A bare substring test on space-stripped text wrongly flagged
  // "often the" (→ "tenth") and "six themes" (→ "sixth"); \b anchors fix that.
  it("does not reject a cross-word junction that spells a rank word (often the → tenth)", () => {
    const input = inputWithNumbers({
      scores: [40],
      ranks: [{ position: 10, out_of: 18 }], // 10 > ceil(18/2)=9 → forbids "tenth"
    });
    // "often the" contains the letters of "tenth" across the word gap.
    const remark = "Rohan is often the first to answer, and scored 40 in PT1.";

    expect(validateFacts(remark, input)).toEqual({ ok: true });
  });

  it("does not reject a cross-word junction that spells a rank word (six themes → sixth)", () => {
    const input = inputWithNumbers({
      scores: [40],
      ranks: [{ position: 6, out_of: 10 }], // 6 > ceil(10/2)=5 → forbids "sixth"
    });
    // "six themes" contains the letters of "sixth" across the word gap.
    const remark = "Rohan explored six themes in his essay, and scored 40 in PT1.";

    expect(validateFacts(remark, input)).toEqual({ ok: true });
  });

  // L8 — the 4-digit YEAR of a cited assessment date must validate, not be
  // flagged invented. (Day "1" here is separately allowed via approved_leave /
  // medical_leave / submitted_count in the inputWithNumbers fixture, so this
  // test still passes under the #24 year-only rule.)
  it("allows the numeric components of a cited assessment date", () => {
    // inputWithNumbers sets conducted_on = "2026-05-01"; 2026 (year) is allowed.
    const input = inputWithNumbers({ scores: [40], percents: [80] });
    const remark =
      "Rohan scored 40 in PT1 on 1 May 2026, which is 80 percent.";

    expect(validateFacts(remark, input)).toEqual({ ok: true });
  });

  // #24 — a date DAY or MONTH component must NOT grant an invented number a free
  // pass. Only the 4-digit year is allowed now, so a fabricated "+18 points"
  // where 18 is merely the assessment day (2026-03-18) is rejected.
  it("rejects an invented number that only matches a date day component", () => {
    const input: DraftInput = {
      student: { full_name: "Rohan" },
      class_context: { name: "Class 8", subject: "Hindi" },
      trend: "improving",
      trajectory: [
        {
          assessment_name: "PT1",
          conducted_on: "2026-03-18", // day 18 — must NOT whitelist 18
          score: 40,
          max_marks: 100,
          percent: 80,
          class_avg: 60,
          rank: null,
          status: "submitted",
        },
      ],
      attendance: {
        total_days: 100,
        present: 90,
        absent: 8,
        approved_leave: 1,
        medical_leave: 1,
        pct_present: 90,
      },
      derived_facts: {
        submitted_count: 1,
        above_class_avg_count: 1,
        most_recent_assessment_name: "PT1",
        most_recent_score: 40,
        most_recent_percent: 80,
        most_improved_gap: null, // no real +18 delta anywhere
        below_failing_line_count: 0,
        consecutive_absences_max_last_30: 2,
      },
    };
    // 18 appears nowhere as a genuine score/percent/count — only as the day.
    const remark =
      "Rohan improved by 18 points this term, and scored 40 in PT1.";

    const result = validateFacts(remark, input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("18");
  });
});
