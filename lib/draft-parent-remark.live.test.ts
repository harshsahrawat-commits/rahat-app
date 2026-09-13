import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { DEFAULT_MODEL, REMARK_MAX_TOKENS } from "./ai-models";
import {
  DraftSchema,
  SYSTEM_PROMPT,
  validateFacts,
  type DraftInput,
} from "./draft-parent-remark";
import { checkVoice } from "./draft-parent-remark-voice";

/**
 * Voice-drift guardrails — the ONLY tests in the suite that hit the real
 * Anthropic API. They generate parent remarks with the production
 * SYSTEM_PROMPT + model and check the output against the voice rules.
 *
 * SKIPPED BY DEFAULT. They cost money, need an API key, are slow, and are
 * non-deterministic — they must never run in CI. Run them by hand:
 *
 *   npm run test:voice
 *
 * Run them BEFORE and AFTER bumping the model in
 * app/api/draft-parent-remark/route.ts — to catch a model change that keeps
 * the facts correct but drifts the calm, plain "kind colleague" voice the
 * SYSTEM_PROMPT defines. Each test prints the generated remark so a human
 * can make the final tone judgment the checker can't.
 */

// Let `npm run test:voice` pick the key up from .env.local without the
// caller having to export it. The skipIf guard below handles its absence.
if (!process.env.ANTHROPIC_API_KEY) {
  try {
    const match = readFileSync(".env.local", "utf8").match(
      /^ANTHROPIC_API_KEY=(.+)$/m,
    );
    if (match) {
      process.env.ANTHROPIC_API_KEY = match[1]!
        .trim()
        .replace(/^["']|["']$/g, "");
    }
  } catch {
    // No .env.local — nothing to load.
  }
}

const SKIP = process.env.SKIP_LLM !== "0" || !process.env.ANTHROPIC_API_KEY;

// Same shared constants the route uses (lib/ai-models.ts), so a model or
// max_tokens change automatically flows into these tests — which is exactly
// the kind of change they exist to vet.
const MODEL = DEFAULT_MODEL;
const MAX_TOKENS = REMARK_MAX_TOKENS;

async function draftRemark(input: DraftInput): Promise<string> {
  const client = new Anthropic();
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `<data>\n${JSON.stringify(input, null, 2)}\n</data>\n\nDraft the parent remark.`,
      },
    ],
    output_config: { format: zodOutputFormat(DraftSchema) },
  });
  if (!response.parsed_output) {
    throw new Error("model returned no parsed output");
  }
  return response.parsed_output.remark;
}

// Fixtures cover the SYSTEM_PROMPT's main branches: an improving student
// with good attendance, an insufficient-data student (fewer than three
// graded assessments), and a declining student below the failing line
// with a run of absences.
const FIXTURES: { name: string; input: DraftInput }[] = [
  {
    name: "improving trend, strong attendance",
    input: {
      student: { full_name: "Rohan Verma" },
      class_context: { name: "Class 8 A", subject: "Hindi" },
      trend: "improving",
      trajectory: [
        { assessment_name: "PT1", conducted_on: "2026-04-05", score: 32, max_marks: 50, percent: 64, class_avg: 60, rank: { position: 12, out_of: 38 }, status: "submitted" },
        { assessment_name: "PT2", conducted_on: "2026-05-02", score: 38, max_marks: 50, percent: 76, class_avg: 64, rank: { position: 6, out_of: 38 }, status: "submitted" },
        { assessment_name: "Half Yearly", conducted_on: "2026-05-18", score: 41, max_marks: 50, percent: 82, class_avg: 67, rank: { position: 4, out_of: 38 }, status: "submitted" },
      ],
      attendance: { total_days: 60, present: 56, absent: 3, approved_leave: 1, medical_leave: 0, pct_present: 93 },
      derived_facts: {
        submitted_count: 3,
        above_class_avg_count: 3,
        most_recent_assessment_name: "Half Yearly",
        most_recent_score: 41,
        most_recent_percent: 82,
        most_improved_gap: { from_name: "PT1", to_name: "PT2", delta_pct: 12 },
        below_failing_line_count: 0,
        consecutive_absences_max_last_30: 1,
      },
    },
  },
  {
    name: "insufficient data, attendance-only focus",
    input: {
      student: { full_name: "Aanya Iyer" },
      class_context: { name: "Class 6 B", subject: "Science" },
      trend: "insufficient_data",
      trajectory: [
        { assessment_name: "PT1", conducted_on: "2026-04-08", score: 30, max_marks: 40, percent: 75, class_avg: 70, rank: { position: 9, out_of: 34 }, status: "submitted" },
        { assessment_name: "PT2", conducted_on: "2026-05-06", score: 33, max_marks: 40, percent: 83, class_avg: 72, rank: { position: 5, out_of: 34 }, status: "submitted" },
      ],
      attendance: { total_days: 58, present: 55, absent: 2, approved_leave: 1, medical_leave: 0, pct_present: 95 },
      derived_facts: {
        submitted_count: 2,
        above_class_avg_count: 2,
        most_recent_assessment_name: "PT2",
        most_recent_score: 33,
        most_recent_percent: 83,
        most_improved_gap: { from_name: "PT1", to_name: "PT2", delta_pct: 8 },
        below_failing_line_count: 0,
        consecutive_absences_max_last_30: 1,
      },
    },
  },
  {
    name: "declining trend, below failing line, absences",
    input: {
      student: { full_name: "Imran Khan" },
      class_context: { name: "Class 9 C", subject: "Mathematics" },
      trend: "declining",
      trajectory: [
        { assessment_name: "PT1", conducted_on: "2026-04-04", score: 22, max_marks: 50, percent: 44, class_avg: 58, rank: { position: 30, out_of: 36 }, status: "submitted" },
        { assessment_name: "PT2", conducted_on: "2026-05-01", score: 14, max_marks: 50, percent: 28, class_avg: 61, rank: { position: 34, out_of: 36 }, status: "submitted" },
        { assessment_name: "Half Yearly", conducted_on: "2026-05-17", score: 13, max_marks: 50, percent: 26, class_avg: 63, rank: { position: 35, out_of: 36 }, status: "submitted" },
      ],
      attendance: { total_days: 60, present: 44, absent: 14, approved_leave: 1, medical_leave: 1, pct_present: 73 },
      derived_facts: {
        submitted_count: 3,
        above_class_avg_count: 0,
        most_recent_assessment_name: "Half Yearly",
        most_recent_score: 13,
        most_recent_percent: 26,
        most_improved_gap: null,
        below_failing_line_count: 2,
        consecutive_absences_max_last_30: 5,
      },
    },
  },
];

describe.skipIf(SKIP)("voice-drift — real-API parent remarks", () => {
  for (const { name, input } of FIXTURES) {
    it(
      `stays on-brand: ${name}`,
      async () => {
        const remark = await draftRemark(input);
        // Printed so a human can judge the soft tone the checker can't.
        console.log(`\n[voice-drift] ${name}\n  ${remark}\n`);

        // Mechanical voice rules — no clichés, no exclamation, length, etc.
        expect(checkVoice(remark).violations).toEqual([]);

        // Facts discipline — no number outside the input data.
        const facts = validateFacts(remark, input);
        expect(facts.ok ? null : facts.reason).toBeNull();

        // First name only — the surname must not appear.
        const surname = input.student.full_name
          .split(/\s+/)
          .slice(1)
          .join(" ");
        if (surname) {
          expect(remark.toLowerCase()).not.toContain(surname.toLowerCase());
        }
      },
      30_000,
    );
  }
});
