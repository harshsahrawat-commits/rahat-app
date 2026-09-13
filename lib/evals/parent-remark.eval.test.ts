import { describe, it, expect } from "vitest";
import { checkVoice } from "@/lib/draft-parent-remark-voice";
import { validateFacts, type DraftInput } from "@/lib/draft-parent-remark";

/**
 * Parent-remark EVAL CORPUS — the growing regression library for the AI
 * parent-meeting remark feature.
 *
 * Unlike the unit tests (draft-parent-remark.test.ts /
 * draft-parent-remark-voice.test.ts), which check each guardrail FUNCTION in
 * isolation, this file curates realistic, FULL generated remarks and runs each
 * through the SAME combined gate the route applies — checkVoice() AND
 * validateFacts() together — asserting the remark is accepted or rejected.
 *
 * The point is "verified forever": every time a bad remark slips past the
 * guardrails in real use (or a good one is wrongly rejected), add it here as a
 * case so that regression can never silently return. Grade the OUTCOME (does
 * the combined gate accept it?), never the model's internal path.
 *
 * No LLM is called — these run on every `npm test`. Seed cases are drawn from
 * the SYSTEM_PROMPT's good/bad examples and the forbidden-phrase + number-
 * grounding failure modes the five-layer defense exists to catch.
 */

// A realistic, fully-grounded input. The numbers validateFacts will ACCEPT are:
// 65 78 84 (scores & percents), 60 71 73 (class averages), 8 5 3 (top-half
// ranks), 36 (class size), 100 (max marks), 50 46 4 0 92 (attendance),
// 3 (submitted / above-avg counts), 6 (most-improved delta), 2 (max
// consecutive absences). Any other number in a remark counts as "invented".
const SAMPLE_INPUT: DraftInput = {
  student: { full_name: "Rohan Sharma" },
  class_context: { name: "Class 7A", subject: "Hindi" },
  trend: "improving",
  trajectory: [
    { assessment_name: "PT1", conducted_on: null, score: 65, max_marks: 100, percent: 65, class_avg: 60, rank: { position: 8, out_of: 36 }, status: "submitted" },
    { assessment_name: "PT2", conducted_on: null, score: 78, max_marks: 100, percent: 78, class_avg: 71, rank: { position: 5, out_of: 36 }, status: "submitted" },
    { assessment_name: "PT3", conducted_on: null, score: 84, max_marks: 100, percent: 84, class_avg: 73, rank: { position: 3, out_of: 36 }, status: "submitted" },
  ],
  attendance: { total_days: 50, present: 46, absent: 4, approved_leave: 0, medical_leave: 0, pct_present: 92 },
  derived_facts: {
    submitted_count: 3,
    above_class_avg_count: 3,
    most_recent_assessment_name: "PT3",
    most_recent_score: 84,
    most_recent_percent: 84,
    most_improved_gap: { from_name: "PT2", to_name: "PT3", delta_pct: 6 },
    below_failing_line_count: 0,
    consecutive_absences_max_last_30: 2,
  },
};

// A student sitting in the BOTTOM HALF of the class — used to exercise the
// word-form bottom-half rank backstop (#23). Positions 28, 30 and 33 of 36 are
// all bottom-half (> ceil(36/2) = 18), so "twenty-eighth", "thirtieth" and
// "thirty-third" must be rejected even though the digit forms never appear.
// Attendance is inherited so 92 stays grounded for the remarks below.
const BOTTOM_HALF_INPUT: DraftInput = {
  ...SAMPLE_INPUT,
  trend: "declining",
  trajectory: [
    { assessment_name: "PT1", conducted_on: null, score: 44, max_marks: 100, percent: 44, class_avg: 60, rank: { position: 28, out_of: 36 }, status: "submitted" },
    { assessment_name: "PT2", conducted_on: null, score: 41, max_marks: 100, percent: 41, class_avg: 62, rank: { position: 30, out_of: 36 }, status: "submitted" },
    { assessment_name: "PT3", conducted_on: null, score: 38, max_marks: 100, percent: 38, class_avg: 63, rank: { position: 33, out_of: 36 }, status: "submitted" },
  ],
  derived_facts: {
    ...SAMPLE_INPUT.derived_facts,
    above_class_avg_count: 0,
    most_recent_assessment_name: "PT3",
    most_recent_score: 38,
    most_recent_percent: 38,
    most_improved_gap: null,
  },
};

// A fixture whose first assessment date has day == 18 ("2026-03-18"), with NO
// real +18 delta and 18 appearing nowhere as a genuine score/percent/count.
// Under the #24 year-only rule the day is no longer whitelisted, so an invented
// "improved by 18 points" (18 = the day) must be rejected. The year 2026 stays
// allowed. (SAMPLE_INPUT's numbers are 65 78 84 60 71 73 8 5 3 36 100 50 46 4 0
// 92 3 6 2 — none is 18.)
const DATE_DAY_INPUT: DraftInput = {
  ...SAMPLE_INPUT,
  trajectory: SAMPLE_INPUT.trajectory.map((r, i) =>
    i === 0 ? { ...r, conducted_on: "2026-03-18" } : r,
  ),
};

// A student holding BOTH a top-half (3/36) and a bottom-half (30/36) rank, so
// the forbidden set is NON-empty ({ "thirtieth" }) — this proves the backstop
// discriminates: the top-half word "third" is allowed while the bottom-half
// word "thirtieth" is rejected, rather than the check being vacuously skipped.
const MIXED_RANK_INPUT: DraftInput = {
  ...SAMPLE_INPUT,
  trajectory: [
    { assessment_name: "PT1", conducted_on: null, score: 65, max_marks: 100, percent: 65, class_avg: 60, rank: { position: 3, out_of: 36 }, status: "submitted" },
    { assessment_name: "PT2", conducted_on: null, score: 78, max_marks: 100, percent: 78, class_avg: 71, rank: { position: 30, out_of: 36 }, status: "submitted" },
  ],
};

type Guard = "voice" | "facts";
type EvalCase = {
  name: string;
  remark: string;
  accept: boolean;
  // For a rejected case, which guardrail must catch it. Documents intent and
  // makes a regression (the wrong guard firing) visible. Omit when a case is
  // deliberately caught by more than one.
  rejectedBy?: Guard;
  // Which grounded input this remark is graded against. Defaults to
  // SAMPLE_INPUT; cases about bottom-half ranks use BOTTOM_HALF_INPUT.
  input?: DraftInput;
};

const CASES: EvalCase[] = [
  // ---- Accepted: clean voice + every number grounded ----
  {
    name: "clean trend remark, all numbers grounded",
    remark:
      "Rohan's marks have moved up steadily this term. He scored 78 in PT2, above the class average of 71, and rose to 84 in PT3. His attendance has been steady at 92 percent.",
    accept: true,
  },
  {
    name: "most-recent-score focus, grounded",
    remark:
      "Rohan scored 84 in his most recent assessment, above the class average of 73. His attendance has been steady at 92 percent.",
    accept: true,
  },
  {
    name: "qualitative, no numeric claims to verify",
    remark:
      "Rohan's results have improved across the term, and his attendance has stayed steady.",
    accept: true,
  },
  {
    name: "cites the most-improved delta from derived_facts, grounded",
    remark: "Rohan's score rose by 6 points from PT2 to PT3, reaching 84.",
    accept: true,
  },
  {
    // #23 — a TOP-half rank word is fine (encouraging, not harsh). Only this
    // student's bottom-half rank words are forbidden, so "third" passes.
    name: "top-half rank cited as a word (third) — allowed",
    remark: "Rohan placed third in his most recent assessment, scoring 84.",
    accept: true,
  },
  {
    // #23 discrimination — same student holds BOTH ranks (3/36 and 30/36), so
    // the forbidden set is non-empty ({ "thirtieth" }). The top-half word
    // "third" must still be allowed: proves the backstop is not just skipping.
    name: "top-half rank word allowed even with a bottom-half rank in the set",
    remark: "Rohan placed third in the class, scoring 78 in PT2.",
    accept: true,
    input: MIXED_RANK_INPUT,
  },
  {
    // #23 — an unrelated prose ordinal ("second half") must still pass even
    // when the student HAS bottom-half rank words that are forbidden.
    name: "unrelated prose ordinal passes despite a bottom-half rank present",
    remark:
      "Rohan's results eased through the second half of the term, and his attendance held at 92 percent.",
    accept: true,
    input: BOTTOM_HALF_INPUT,
  },

  // ---- Rejected by validateFacts: a number not present in the input ----
  {
    name: "invented improvement figure (+18)",
    remark:
      "Rohan has improved by 18 points since the start of the term, and scored 84 in PT3.",
    accept: false,
    rejectedBy: "facts",
  },
  {
    name: "believable but ungrounded class average (75)",
    remark: "Rohan scored 84 in PT3, above the class average of 75.",
    accept: false,
    rejectedBy: "facts",
  },
  {
    // #24 — 18 is only the assessment DAY (2026-03-18), not a real delta. The
    // year-only date rule drops the day from the allowed set, so validateFacts
    // must reject this fabrication that used to slip through on the date pollution.
    name: "invented +18 that only matches a date day component — rejected",
    remark: "Rohan improved by 18 points this term, and scored 84 in PT3.",
    accept: false,
    rejectedBy: "facts",
    input: DATE_DAY_INPUT,
  },
  {
    name: "bottom-half rank cited as a digit (30 of 36) — not in the allowed set",
    remark: "Rohan placed 30 of 36 in the class this term. He scored 84 in PT3.",
    accept: false,
    rejectedBy: "facts",
  },
  {
    // #23 — the same harsh rank spelled as a WORD. The digit net can't see it
    // and checkVoice only catches digit ordinals, so validateFacts' word
    // backstop is what must reject this.
    name: "bottom-half rank cited as a word (thirtieth) — word backstop rejects",
    remark:
      "Rohan placed thirtieth in the class this term. His attendance has been steady at 92 percent.",
    accept: false,
    rejectedBy: "facts",
    input: BOTTOM_HALF_INPUT,
  },
  {
    // #23 discrimination — the bottom-half counterpart of the mixed-rank pair
    // above. Same non-empty forbidden set; citing the bottom-half word
    // "thirtieth" must be rejected while "third" (above) is allowed.
    name: "bottom-half rank word rejected even alongside a top-half rank",
    remark: "Rohan placed thirtieth in the class, scoring 78 in PT2.",
    accept: false,
    rejectedBy: "facts",
    input: MIXED_RANK_INPUT,
  },

  // ---- Rejected by checkVoice: forbidden phrasing / formatting ----
  {
    name: "forbidden cliche: shows great potential",
    remark:
      "Rohan shows great potential this term, and scored 84 in PT3. His attendance has been steady at 92 percent.",
    accept: false,
    rejectedBy: "voice",
  },
  {
    name: "forbidden forward-looking coaching close",
    remark:
      "Rohan scored 84 in PT3, above the class average of 73. Continued effort will help him going forward.",
    accept: false,
    rejectedBy: "voice",
  },
  {
    name: "dramatic verb: surged",
    remark:
      "Rohan's marks surged to 84 in PT3 this term. His attendance has been steady at 92 percent.",
    accept: false,
    rejectedBy: "voice",
  },
  {
    name: "exclamation mark",
    remark:
      "Rohan scored 84 in PT3, his best result this term! His attendance has been steady at 92 percent.",
    accept: false,
    rejectedBy: "voice",
  },
  {
    name: "em dash",
    remark:
      "Rohan scored 84 in PT3 — his best result so far. His attendance has been steady at 92 percent.",
    accept: false,
    rejectedBy: "voice",
  },
  {
    name: "more than three sentences",
    remark:
      "Rohan scored 65 in PT1. He scored 78 in PT2. He scored 84 in PT3. His attendance has been steady.",
    accept: false,
    rejectedBy: "voice",
  },

  // ---- Rejected on multiple counts (voice + facts together) ----
  {
    name: "stacked failures: cliches, invented number, exclamation",
    remark:
      "Rohan shows great potential and improved by 95 percent! He is a bright student.",
    accept: false,
  },
];

function combinedGate(remark: string, input: DraftInput = SAMPLE_INPUT) {
  const voice = checkVoice(remark);
  const facts = validateFacts(remark, input);
  return { voice, facts, accepted: voice.ok && facts.ok };
}

describe("parent-remark eval corpus — combined guardrail gate", () => {
  for (const c of CASES) {
    it(`${c.accept ? "accepts" : "rejects"}: ${c.name}`, () => {
      const { voice, facts, accepted } = combinedGate(c.remark, c.input);
      expect(accepted).toBe(c.accept);

      if (!c.accept && c.rejectedBy === "voice") {
        expect(voice.ok).toBe(false);
      }
      if (!c.accept && c.rejectedBy === "facts") {
        // Facts must reject AND voice must pass, so the case genuinely
        // exercises the number-grounding net rather than the voice rules.
        expect(facts.ok).toBe(false);
        expect(voice.ok).toBe(true);
      }
    });
  }
});
