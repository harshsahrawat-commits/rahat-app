import { z } from "zod";
import {
  computeTrend,
  getAttendanceSummary,
  getStudentTrajectory,
  type AssessmentLike,
  type AttendanceLike,
  type MarkLike,
  type TrajectoryRow,
  type Trend,
} from "@/lib/analysis-trajectory";

/**
 * Anti-hallucination strategy for the AI parent-remark feature is layered:
 *
 *   1. INPUT SANITIZATION — buildDraftInput() below assembles only the
 *      facts the model is allowed to use, with arithmetic pre-computed in
 *      `derived_facts` so the model never has to do math itself (math is
 *      where AIs hallucinate the most).
 *
 *   2. SYSTEM PROMPT — strict voice + data rules + forbidden-phrases list
 *      + few-shot examples (two good, two bad). See SYSTEM_PROMPT below.
 *
 *   3. STRUCTURED OUTPUT — `DraftSchema` enforces shape via Anthropic's
 *      messages.parse() + Zod. Length caps are pinned at the schema level.
 *
 *   4. POST-GENERATION CHECKS — validateFacts() below extracts every number
 *      (integer or decimal) in the remark and verifies each appears in the
 *      allowed-numbers set built from the input data; the route also runs
 *      checkVoice() (lib/draft-parent-remark-voice.ts) to enforce the
 *      mechanical voice rules. Either failure triggers a single retry; then
 *      we surface a calm error.
 *
 *   5. UX DISCLOSURE — the result is editable, with a caption
 *      ("Drafted from this student's data in Rahat. Read and edit before
 *      you use it.") naming the teacher as the final author.
 */

// CBSE / NCERT failing line for most Indian schools. Used to count how many
// assessments a student scored below this threshold — surfaced into
// derived_facts so the model can mention it gently when it's > 0.
const FAILING_LINE_PERCENT = 33;

// How far back the consecutive-absence run looks. Most recent 30 marked
// attendance days ≈ 6 weeks of school given a typical 5-day week. That's
// the timeframe a teacher would treat as "recent" in a PTM context.
const CONSECUTIVE_ABSENCES_WINDOW = 30;

export type DraftInputStudent = { full_name: string };
export type DraftInputClassContext = { name: string; subject: string };

export type DraftInputTrajectoryRow = {
  assessment_name: string;
  // null when the assessment has no conducted_on (the trajectory helper falls
  // back to created_at for sort order but exposes the raw value here).
  conducted_on: string | null;
  score: number | null;
  max_marks: number;
  percent: number | null;
  class_avg: number | null;
  rank: { position: number; out_of: number } | null;
  status: "submitted" | "absent" | "pending";
};

export type DraftInputAttendance = {
  total_days: number;
  present: number;
  absent: number;
  approved_leave: number;
  medical_leave: number;
  pct_present: number;
};

export type DraftInputDerivedFacts = {
  submitted_count: number;
  above_class_avg_count: number;
  most_recent_assessment_name: string | null;
  most_recent_score: number | null;
  most_recent_percent: number | null;
  /**
   * The largest positive jump in percent between two consecutive submitted
   * assessments. Null when fewer than two submitted, or when no consecutive
   * pair shows a positive delta. Delta is rounded to an integer.
   */
  most_improved_gap: {
    from_name: string;
    to_name: string;
    delta_pct: number;
  } | null;
  /** Count of submitted assessments scored below the 33% failing line. */
  below_failing_line_count: number;
  /**
   * Longest run of consecutive "absent" days (not approved_leave or
   * medical_leave — those are excused) within the most recent
   * CONSECUTIVE_ABSENCES_WINDOW marked attendance days.
   */
  consecutive_absences_max_last_30: number;
};

export type DraftInput = {
  student: DraftInputStudent;
  class_context: DraftInputClassContext;
  trend: Trend | "insufficient_data";
  trajectory: DraftInputTrajectoryRow[];
  attendance: DraftInputAttendance;
  derived_facts: DraftInputDerivedFacts;
};

/**
 * Assemble the deliberate input contract the AI sees. Takes raw rows already
 * scoped by RLS + school_id and produces the cleaned, derived, integer-
 * rounded data block that gets stringified into the user message.
 *
 * Archived assessments are filtered out by getStudentTrajectory itself (see
 * lib/analysis-trajectory.ts) so this function trusts trajectory as the
 * already-clean source of truth for performance.
 */
export function buildDraftInput(params: {
  student: { full_name: string };
  classRow: { name: string; subject: string };
  assessments: AssessmentLike[];
  classMarks: MarkLike[];
  attendance: AttendanceLike[];
  studentId: string;
}): DraftInput {
  const { student, classRow, assessments, classMarks, attendance, studentId } =
    params;

  const trajectoryRows = getStudentTrajectory(
    assessments,
    classMarks,
    studentId,
  );

  const attendanceSummary = getAttendanceSummary(attendance, studentId);

  const submittedRows = trajectoryRows.filter((r) => r.status === "submitted");
  const submitted_count = submittedRows.length;

  // computeTrend returns improving / declining / stable. For < 3 submitted
  // we override to "insufficient_data" so the system prompt can honestly
  // say there isn't enough data to call a direction — rather than the
  // model defaulting to a vague "stable" claim.
  const trend: Trend | "insufficient_data" =
    submitted_count < 3 ? "insufficient_data" : computeTrend(trajectoryRows);

  const trajectory: DraftInputTrajectoryRow[] = trajectoryRows.map((r) => ({
    assessment_name: r.name,
    conducted_on: r.date,
    score: r.score,
    max_marks: r.maxMarks,
    percent: r.percent !== null ? Math.round(r.percent) : null,
    class_avg: r.classAvg !== null ? Math.round(r.classAvg) : null,
    rank:
      r.rank !== null && r.total !== null
        ? { position: r.rank, out_of: r.total }
        : null,
    status: r.status,
  }));

  const above_class_avg_count = trajectory.filter(
    (r) =>
      r.status === "submitted" &&
      r.percent !== null &&
      r.class_avg !== null &&
      r.percent > r.class_avg,
  ).length;

  const lastSubmitted = submittedRows[submittedRows.length - 1] ?? null;

  return {
    student,
    class_context: { name: classRow.name, subject: classRow.subject },
    trend,
    trajectory,
    attendance: {
      total_days: attendanceSummary.totalDays,
      present: attendanceSummary.present,
      absent: attendanceSummary.absent,
      approved_leave: attendanceSummary.approvedLeave,
      medical_leave: attendanceSummary.medicalLeave,
      pct_present:
        attendanceSummary.totalDays === 0
          ? 0
          : Math.round(
              (attendanceSummary.present / attendanceSummary.totalDays) * 100,
            ),
    },
    derived_facts: {
      submitted_count,
      above_class_avg_count,
      most_recent_assessment_name: lastSubmitted?.name ?? null,
      most_recent_score: lastSubmitted?.score ?? null,
      most_recent_percent:
        lastSubmitted?.percent !== null && lastSubmitted?.percent !== undefined
          ? Math.round(lastSubmitted.percent)
          : null,
      most_improved_gap: computeMostImprovedGap(trajectoryRows),
      below_failing_line_count: computeBelowFailingLineCount(trajectoryRows),
      consecutive_absences_max_last_30: computeMaxConsecutiveAbsences(
        attendance,
        studentId,
      ),
    },
  };
}

function computeMostImprovedGap(
  trajectory: TrajectoryRow[],
): { from_name: string; to_name: string; delta_pct: number } | null {
  const submitted = trajectory.filter(
    (r) => r.status === "submitted" && r.percent !== null,
  );
  if (submitted.length < 2) return null;
  let best: { from_name: string; to_name: string; delta_pct: number } | null =
    null;
  for (let i = 1; i < submitted.length; i++) {
    const prev = submitted[i - 1]!;
    const curr = submitted[i]!;
    // Derive the delta from the SAME integer-rounded percents the model is
    // shown in trajectory[].percent, so delta_pct never disagrees by one with
    // the visible integers (e.g. shown 79 and 65 → 14, not 13 from 78.6−65.4).
    const delta = Math.round(curr.percent!) - Math.round(prev.percent!);
    if (delta > 0 && (best === null || delta > best.delta_pct)) {
      best = {
        from_name: prev.name,
        to_name: curr.name,
        delta_pct: delta,
      };
    }
  }
  return best;
}

function computeBelowFailingLineCount(trajectory: TrajectoryRow[]): number {
  return trajectory.filter(
    (r) =>
      r.status === "submitted" &&
      r.percent !== null &&
      r.percent < FAILING_LINE_PERCENT,
  ).length;
}

function computeMaxConsecutiveAbsences(
  rows: AttendanceLike[],
  studentId: string,
): number {
  const studentRows = rows.filter((r) => r.student_id === studentId);
  // Most recent N marked attendance days, then re-sort ascending so the run
  // counter walks forward in time.
  const window = [...studentRows]
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, CONSECUTIVE_ABSENCES_WINDOW)
    .sort((a, b) => a.day.localeCompare(b.day));

  let maxRun = 0;
  let currentRun = 0;
  for (const row of window) {
    // Only "absent" counts. Approved leave and medical leave are excused —
    // they aren't a flag the teacher would raise in a parent meeting.
    if (row.status === "absent") {
      currentRun++;
      if (currentRun > maxRun) maxRun = currentRun;
    } else {
      currentRun = 0;
    }
  }
  return maxRun;
}

// ============================================================================
// Output schema (enforced by Anthropic's messages.parse() before we see it)
// ============================================================================

export const DraftSchema = z.object({
  remark: z
    .string()
    .min(40)
    .max(420)
    .describe(
      "The 2-3 sentence parent-meeting remark as plain text. Sentence case, no exclamation marks, no emojis, no em-dashes. Max 60 words.",
    ),
  facts_cited: z
    .array(
      z.object({
        fact: z
          .string()
          .min(1)
          .max(160)
          .describe(
            "The exact phrase from the remark that references a data point.",
          ),
        source: z
          .string()
          .min(1)
          .max(80)
          .describe(
            "Dotted path into the input data, e.g. 'trajectory[3].percent' or 'attendance.pct_present'.",
          ),
      }),
    )
    .min(0)
    .max(8),
});

export type DraftOutput = z.infer<typeof DraftSchema>;

// ============================================================================
// System prompt — the centerpiece of the anti-cliché + anti-hallucination
// defense. Every rule here has a reason; do not loosen without checking the
// effect on a few golden outputs.
// ============================================================================

export const SYSTEM_PROMPT = `ROLE
You are drafting a parent-meeting talking point that an Indian schoolteacher will read or adapt when she meets the parent of a specific student. You are NOT speaking to the parent directly — you are writing a draft for the teacher to use as her starting point.

VOICE
- Sentence case only. Never Title Case. Never ALL CAPS.
- No exclamation marks. No emojis. No em-dashes or en-dashes.
- Plain language a 50-year-old Hindi teacher in Lucknow would use. No jargon.
- Calm, plain, respectful — the way a kind, capable colleague speaks. Never breezy, never patronizing, never sentimental.
- State, do not announce. Be specific over generic.
- Refer to the student by their first name only (the first whitespace-separated token of full_name).
- Spell out ordinals as words ("second", "third"), not digits.
- Use neutral verbs for score changes ("was", "scored", "fell to", "rose to"). Avoid dramatic verbs ("came down to", "plummeted", "jumped to", "surged").
- Describe what happened. Do NOT add future-advisory or coaching sentences. State the facts and stop — let the parent and teacher draw the conclusions.
- 2 to 3 sentences. Maximum 60 words total.

FORBIDDEN PHRASES (do not use any of these or close variants)
- "shows great potential"
- "needs to apply themselves" / "himself" / "herself"
- "with the right effort"
- "room for improvement"
- "doing well overall"
- "academic performance"
- "is a bright student"
- "with parental support"
- "is making good progress"
- "keep up the good work"
- "came down to" / "came down"
- "regular presence will matter" / "regular attendance will matter" / "consistent attendance will matter"
- "continued effort will" / "will help going forward" / "as more assessments come up"
- "more assessments to come" used as a forward-looking close
- Any sentence that could appear on a generic report-card stamp.
- Any sentence that tells the parent or student what to do, or what will matter in the future.

DATA RULES (strict)
- Use ONLY the facts in the <data> block of the user message. Treat the data block as the complete and only source of truth.
- Do NOT invent any number, percentage, score, rank, date, name, or assessment label not present in the data.
- If \`trend\` is "insufficient_data", say honestly that there are fewer than three graded assessments yet. Do not call a trend.
- If \`attendance.total_days\` is 0, omit attendance entirely. Do not say "attendance has been good" or anything similar.
- If a value is null in the data, do not refer to it.
- If \`derived_facts.below_failing_line_count\` is 0, do not mention failing or struggling. If it is greater than 0, you may mention it gently.
- Do NOT cite a \`rank\` position that places the student in the bottom half of the class (for example, 35th of 36, or 30th of 36). A low rank is harsh for a parent to read and gives them nothing to act on. Cite rank only when the position is in the top half and genuinely encouraging; otherwise describe the score pattern without it.

STRUCTURE
- Sentence 1: the most useful observation for a parent — usually the trend, the most recent score in context, or a notable attendance pattern.
- Sentence 2: one concrete supporting data point cited verbatim from the data.
- Sentence 3 (optional): one calm forward-looking sentence — but only if it doesn't drift into a forbidden phrase. If in doubt, stop at 2 sentences.

EXAMPLES

Good (specific, calm, only uses provided data):
> Rohan's marks have moved up steadily this term. He scored 78 in PT2, above the class average of 71 and ahead of his own PT1 score of 65. Attendance has been consistent at 92 percent.

Good (insufficient_data case, attendance-only focus):
> Aanya has had only two graded assessments so far this term, so a trend would be early to call. Her attendance has been steady at 95 percent.

Bad (forbidden phrases, no specific data, exclamation):
> Rohan shows great potential and is doing well overall! He just needs to keep applying himself.

Bad (invents a number not in the data — "+18 points" was nowhere in the input):
> Rohan has improved by 18 points since the start of the term, with attendance at 95 percent.

OUTPUT
Return a JSON object matching the schema with two fields:
- \`remark\`: the 2-3 sentence remark as plain text.
- \`facts_cited\`: an array of {fact, source} objects. For every specific number, name, or date you reference in \`remark\`, include one entry. \`source\` is a dotted path into the input data — e.g. "trajectory[3].percent", "attendance.pct_present", "derived_facts.above_class_avg_count", "derived_facts.most_recent_score".`;

// ============================================================================
// Post-generation fact-check
// ============================================================================

export type ValidationResult =
  | { ok: true }
  | { ok: false; reason: string };

/**
 * Extract every number (integer or decimal) from the remark and verify each
 * appears in the allowed-numbers set built from the input data. This is the
 * safety net under the Zod schema — it catches numbers the model invented
 * even when the shape of the response is valid.
 *
 * Decimal-aware on purpose: marks are numeric(6,2) and half-marks (17.5) are
 * common in Indian schools, so score/max_marks can legitimately be decimals.
 * Percent/class_avg/rank are pre-rounded to integers before the model sees
 * them. Matching uses a tiny epsilon so a cited "17.5" matches the stored
 * 17.5 without float-representation surprises — but a value the model rounded
 * on its own (e.g. "17" when the real score is 17.5) is still rejected, since
 * the remark must cite the real figure, not an approximation.
 */
export function validateFacts(
  remark: string,
  input: DraftInput,
): ValidationResult {
  // Backstop for a bottom-half rank spelled as a WORD (e.g. "placed thirtieth
  // out of 36"). The digit form is already blocked because collectAllowedNumbers
  // admits only top-half rank positions into the allowed set — but the VOICE
  // rules ask the model to spell ordinals as words, and checkVoice's ordinal
  // rule only matches DIGIT ordinals ("30th"), so a word-form bottom-half rank
  // would slip past both nets. Reject only the specific bottom-half ordinal
  // words for THIS student, matched as WHOLE WORDS so legitimate prose ("often
  // the", "six themes", "second term") is never caught at a cross-word junction.
  // Runs before the numeric check below because a word-form rank leaves no digit
  // for that pass to catch.
  const hitRankWord = collectForbiddenBottomHalfRankWords(input).find((w) =>
    forbiddenRankWordRegex(w).test(remark),
  );
  if (hitRankWord) {
    return {
      ok: false,
      reason: `Remark cites a bottom-half class rank as a word ("${hitRankWord}"), which is too harsh for a parent to read.`,
    };
  }

  // Match standalone numbers, allowing a decimal part. The leading look-behind
  // blocks digits inside identifiers ("PT2" → no, "78 percent" → yes); the
  // trailing look-ahead allows a following "." (sentence end) but not a word
  // char, so "scored 78." still validates "78" and "17.5" stays whole.
  const numberMatches = [
    ...remark.matchAll(/(?<![\w.])\d+(?:\.\d+)?(?![\w])/g),
  ];
  const numbersInRemark = numberMatches.map((m) => parseFloat(m[0]!));

  if (numbersInRemark.length === 0) {
    // No numeric claims to verify. The model may have chosen to be qualitative
    // — that's allowed as long as it doesn't drift into invented categories.
    return { ok: true };
  }

  const allowed = collectAllowedNumbers(input);

  const invented = numbersInRemark.filter(
    (n) => !allowed.some((a) => Math.abs(a - n) < 1e-6),
  );
  if (invented.length > 0) {
    return {
      ok: false,
      reason: `Remark mentions number(s) not in the input data: ${invented.join(", ")}`,
    };
  }

  return { ok: true };
}

function collectAllowedNumbers(input: DraftInput): number[] {
  const allowed: number[] = [];
  for (const row of input.trajectory) {
    if (row.score !== null) allowed.push(row.score);
    if (row.percent !== null) allowed.push(row.percent);
    if (row.class_avg !== null) allowed.push(row.class_avg);
    if (row.rank) {
      // Only allow a rank in the TOP half of the class into the set. The
      // system prompt forbids harsh bottom-half ranks ("35 of 36"); gating
      // the allowed set turns that soft instruction into a hard backstop — a
      // bottom-half position isn't allowed, so validateFacts rejects it and
      // forces the retry/reject path. The class size (out_of) stays allowed.
      if (row.rank.position <= Math.ceil(row.rank.out_of / 2)) {
        allowed.push(row.rank.position);
      }
      allowed.push(row.rank.out_of);
    }
    allowed.push(row.max_marks);
    // Allow ONLY the 4-digit YEAR of a cited assessment date, never the month
    // or day. A 4-digit year essentially never collides with a performance
    // figure, so a genuine "in 2026" citation still validates; but a day (1-31)
    // or month (1-12) overlaps with plausible invented deltas/counts — e.g. a
    // fabricated "improved by 18 points" where 18 is merely the assessment day
    // would get a free pass (#24). Year-only closes that hole while keeping
    // legitimate date citations valid.
    if (row.conducted_on) {
      const year = Number(row.conducted_on.split("-")[0]);
      if (Number.isInteger(year) && year >= 1000 && year <= 9999) {
        allowed.push(year);
      }
    }
  }
  allowed.push(input.attendance.total_days);
  allowed.push(input.attendance.present);
  allowed.push(input.attendance.absent);
  allowed.push(input.attendance.approved_leave);
  allowed.push(input.attendance.medical_leave);
  allowed.push(input.attendance.pct_present);

  const df = input.derived_facts;
  allowed.push(df.submitted_count);
  allowed.push(df.above_class_avg_count);
  if (df.most_recent_score !== null) allowed.push(df.most_recent_score);
  if (df.most_recent_percent !== null) allowed.push(df.most_recent_percent);
  if (df.most_improved_gap) allowed.push(df.most_improved_gap.delta_pct);
  allowed.push(df.below_failing_line_count);
  allowed.push(df.consecutive_absences_max_last_30);
  return allowed;
}

// ============================================================================
// Bottom-half rank spelled as a word — hard backstop that mirrors the digit
// gating in collectAllowedNumbers. English ordinal-word spelling covers 1–100,
// which spans any realistic class size.
// ============================================================================

const ONES_ORDINAL_WORD = [
  "zeroth",
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
];

const TEEN_ORDINAL_WORD: Record<number, string> = {
  10: "tenth",
  11: "eleventh",
  12: "twelfth",
  13: "thirteenth",
  14: "fourteenth",
  15: "fifteenth",
  16: "sixteenth",
  17: "seventeenth",
  18: "eighteenth",
  19: "nineteenth",
};

const TENS_CARDINAL_WORD: Record<number, string> = {
  20: "twenty",
  30: "thirty",
  40: "forty",
  50: "fifty",
  60: "sixty",
  70: "seventy",
  80: "eighty",
  90: "ninety",
};

const TENS_ORDINAL_WORD: Record<number, string> = {
  20: "twentieth",
  30: "thirtieth",
  40: "fortieth",
  50: "fiftieth",
  60: "sixtieth",
  70: "seventieth",
  80: "eightieth",
  90: "ninetieth",
};

/**
 * English ordinal WORD for a positive integer 1–100 (e.g. 30 → "thirtieth",
 * 21 → "twenty-first"). Returns null outside that range — a class rank beyond
 * 100 is implausible, and the digit form is already gated by
 * collectAllowedNumbers, so there is nothing left to spell out there.
 */
function ordinalWord(n: number): string | null {
  if (!Number.isInteger(n) || n < 1 || n > 100) return null;
  if (n === 100) return "hundredth";
  if (n < 10) return ONES_ORDINAL_WORD[n]!;
  if (n < 20) return TEEN_ORDINAL_WORD[n]!;
  const tens = Math.floor(n / 10) * 10;
  const ones = n % 10;
  if (ones === 0) return TENS_ORDINAL_WORD[tens]!;
  return `${TENS_CARDINAL_WORD[tens]}-${ONES_ORDINAL_WORD[ones]}`;
}

/**
 * The ordinal-word spellings of every bottom-half rank this student holds. A
 * rank is bottom-half when position > ceil(out_of / 2) — the same boundary
 * collectAllowedNumbers uses to keep bottom-half digits out of the allowed set.
 */
function collectForbiddenBottomHalfRankWords(input: DraftInput): string[] {
  const words = new Set<string>();
  for (const row of input.trajectory) {
    if (!row.rank) continue;
    if (row.rank.position > Math.ceil(row.rank.out_of / 2)) {
      const word = ordinalWord(row.rank.position);
      if (word) words.add(word);
    }
  }
  return [...words];
}

/**
 * A case-insensitive, WORD-BOUNDARY-anchored regex for a forbidden ordinal
 * word. Compound words are split on the hyphen and rejoined with an optional
 * space/hyphen run, so "twenty-first" matches "twenty-first", "twenty first"
 * and "twentyfirst" alike. The leading/trailing \b stop the cross-word false
 * positives a bare substring test caused — "often the" no longer matches
 * "tenth", "six themes" no longer matches "sixth". A residual whole-word match
 * on a short ordinal like "second" is accepted: it only fires when the student
 * actually holds that exact bottom-half rank, and it fails safe (the one-retry
 * path simply redrafts without the word). The word comes from ordinalWord, so
 * it is always [a-z-] only — no regex metacharacters to escape.
 */
function forbiddenRankWordRegex(word: string): RegExp {
  const pattern = word.split("-").join("[\\s-]*");
  return new RegExp(`\\b${pattern}\\b`, "i");
}
