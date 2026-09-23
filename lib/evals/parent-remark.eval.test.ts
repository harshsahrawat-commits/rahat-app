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
// 65 78 84 (scores & percents), 60 71 73 (class averages), 100 (max marks),
// 50 46 4 0 92 (attendance), 3 (submitted / above-avg counts), 6 (most-improved
// delta), 2 (max consecutive absences). Any other number in a remark counts as
// "invented". There is no rank or class size: parents never see a child's place
// in the class (issue #96).
const SAMPLE_INPUT: DraftInput = {
  student: { full_name: "Rohan Sharma" },
  class_context: { name: "Class 7A", subject: "Hindi" },
  trend: "improving",
  trajectory: [
    { assessment_name: "PT1", conducted_on: null, score: 65, max_marks: 100, percent: 65, class_avg: 60, status: "submitted" },
    { assessment_name: "PT2", conducted_on: null, score: 78, max_marks: 100, percent: 78, class_avg: 71, status: "submitted" },
    { assessment_name: "PT3", conducted_on: null, score: 84, max_marks: 100, percent: 84, class_avg: 73, status: "submitted" },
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

// A student whose scores are falling, below the class average each time: the
// case where a harsh place in the class was most tempting to cite.
// Attendance is inherited so 92 stays grounded for the remarks below.
const DECLINING_INPUT: DraftInput = {
  ...SAMPLE_INPUT,
  trend: "declining",
  trajectory: [
    { assessment_name: "PT1", conducted_on: null, score: 44, max_marks: 100, percent: 44, class_avg: 60, status: "submitted" },
    { assessment_name: "PT2", conducted_on: null, score: 41, max_marks: 100, percent: 41, class_avg: 62, status: "submitted" },
    { assessment_name: "PT3", conducted_on: null, score: 38, max_marks: 100, percent: 38, class_avg: 63, status: "submitted" },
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
// Under the year-only rule (old repository issue #24) the day is no longer whitelisted, so an invented
// "improved by 18 points" (18 = the day) must be rejected. The year 2026 stays
// allowed. (SAMPLE_INPUT's numbers are 65 78 84 60 71 73 100 50 46 4 0 92 3 6
// 2 — none is 18.)
const DATE_DAY_INPUT: DraftInput = {
  ...SAMPLE_INPUT,
  trajectory: SAMPLE_INPUT.trajectory.map((r, i) =>
    i === 0 ? { ...r, conducted_on: "2026-03-18" } : r,
  ),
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
  // SAMPLE_INPUT.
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
    // An ordinary ordinal ("second half") is not a place in the class.
    name: "prose ordinal, not a place in the class",
    remark:
      "Rohan's results eased through the second half of the term, and his attendance held at 92 percent.",
    accept: true,
    input: DECLINING_INPUT,
  },
  {
    // Marks out of the test's maximum are not a head count of the class.
    name: "a score out of the maximum marks",
    remark: "Rohan scored 84 out of 100 in PT3, above the class average of 73.",
    accept: true,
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
    // 18 is only the assessment DAY (2026-03-18), not a real delta. The
    // year-only date rule drops the day from the allowed set, so validateFacts
    // must reject this fabrication that used to slip through on the date pollution.
    name: "invented +18 that only matches a date day component — rejected",
    remark: "Rohan improved by 18 points this term, and scored 84 in PT3.",
    accept: false,
    rejectedBy: "facts",
    input: DATE_DAY_INPUT,
  },
  // ---- Rejected by validateFacts: a place in the class (issue #96) ----
  // Parents see a class average, never a rank: not a good one, not a bad one.
  {
    name: "a good place, spelled out (placed third)",
    remark: "Rohan placed third in his most recent assessment, scoring 84.",
    accept: false,
    rejectedBy: "facts",
  },
  {
    name: "a place with a class size, in digits (30 of 36)",
    remark: "Rohan placed 30 of 36 in the class this term. He scored 84 in PT3.",
    accept: false,
    rejectedBy: "facts",
  },
  {
    name: "a harsh place spelled out (thirtieth)",
    remark:
      "Rohan placed thirtieth in the class this term. His attendance has been steady at 92 percent.",
    accept: false,
    rejectedBy: "facts",
    input: DECLINING_INPUT,
  },
  {
    name: "the word itself (ranked)",
    remark: "Rohan ranked well this term, scoring 84 in PT3.",
    accept: false,
    rejectedBy: "facts",
  },
  {
    name: "top of the class, with no number at all",
    remark: "Rohan was at the top of the class in PT3, with a score of 84.",
    accept: false,
    rejectedBy: "facts",
  },
  {
    name: "a standing implied by most of the class",
    remark: "Rohan scored 84 in PT3, ahead of most of his classmates.",
    accept: false,
    rejectedBy: "facts",
  },
  {
    name: "a place within a group (in the top five)",
    remark: "Rohan's 84 in PT3 puts him in the top five this term.",
    accept: false,
    rejectedBy: "facts",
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
