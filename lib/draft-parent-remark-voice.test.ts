import { describe, it, expect } from "vitest";
import { checkVoice } from "./draft-parent-remark-voice";

// On-brand reference remarks, lifted from the SYSTEM_PROMPT's "Good"
// examples in lib/draft-parent-remark.ts.
const CLEAN_REMARK =
  "Rohan's marks have moved up steadily this term. He scored 78 in PT2, above the class average of 71 and ahead of his own PT1 score of 65. Attendance has been consistent at 92 percent.";

const CLEAN_INSUFFICIENT_DATA =
  "Aanya has had only two graded assessments so far this term, so a trend would be early to call. Her attendance has been steady at 95 percent.";

describe("checkVoice — clean remarks", () => {
  it("passes an on-brand remark with no violations", () => {
    expect(checkVoice(CLEAN_REMARK)).toEqual({ ok: true, violations: [] });
  });

  it("passes the insufficient-data example", () => {
    expect(checkVoice(CLEAN_INSUFFICIENT_DATA).ok).toBe(true);
  });
});

describe("checkVoice — hard rule violations", () => {
  it("flags an exclamation mark", () => {
    const r = checkVoice("Rohan did well this term. Strong work all year!");
    expect(r.ok).toBe(false);
    expect(r.violations.map((v) => v.rule)).toContain("exclamation-mark");
  });

  it("flags an em dash", () => {
    const r = checkVoice(
      "Rohan scored 78 in PT2 — his best result so far. Attendance has been steady.",
    );
    expect(r.violations.map((v) => v.rule)).toContain("em-or-en-dash");
  });

  it("flags an emoji", () => {
    const r = checkVoice("Rohan scored 78 in PT2. A solid result this term 👍");
    expect(r.violations.map((v) => v.rule)).toContain("emoji");
  });

  it("flags a digit ordinal", () => {
    const r = checkVoice(
      "Rohan placed 2nd in the class this term. Attendance has been steady at 92 percent.",
    );
    expect(r.violations.map((v) => v.rule)).toContain("digit-ordinal");
  });

  it("flags an all-caps word", () => {
    const r = checkVoice(
      "Rohan scored 78 in PT2. His attendance has been GREAT this term.",
    );
    expect(r.violations.map((v) => v.rule)).toContain("all-caps");
  });

  it("flags a remark well past the word-count guardrail", () => {
    const longRemark = `${Array(80).fill("word").join(" ")}.`;
    expect(checkVoice(longRemark).violations.map((v) => v.rule)).toContain(
      "too-long",
    );
  });

  it("tolerates a remark a few words past the 60-word target", () => {
    // 65 words — over the prompt's target but within the guardrail's
    // tolerance. A few words of LLM variance is not voice drift.
    const remark = `${Array(65).fill("word").join(" ")}.`;
    expect(checkVoice(remark).violations.map((v) => v.rule)).not.toContain(
      "too-long",
    );
  });

  it("flags more than three sentences", () => {
    const r = checkVoice("One thing. Two thing. Three thing. Four thing.");
    expect(r.violations.map((v) => v.rule)).toContain("too-many-sentences");
  });

  it("does not flag assessment labels like PT1 as all-caps", () => {
    // PT1 / PT2 are two-letter prefixes — must not trip the all-caps rule.
    expect(checkVoice(CLEAN_REMARK).ok).toBe(true);
  });
});

describe("checkVoice — banned phrases", () => {
  it("flags a forbidden cliche", () => {
    const r = checkVoice(
      "Rohan shows great potential this term. Attendance has been steady at 92 percent.",
    );
    expect(r.ok).toBe(false);
    expect(r.violations.map((v) => v.detail)).toContain(
      '"shows great potential"',
    );
  });

  it("flags a dramatic verb", () => {
    const r = checkVoice(
      "Rohan's marks plummeted this term. Attendance has been steady at 92 percent.",
    );
    expect(r.violations.map((v) => v.rule)).toContain("banned-phrase");
  });

  it("is case-insensitive on banned phrases", () => {
    const r = checkVoice(
      "Rohan Shows Great Potential here. Attendance has been steady at 92 percent.",
    );
    expect(r.ok).toBe(false);
  });

  it("reports every violation in a remark that breaks several rules", () => {
    // Forbidden phrases plus an exclamation mark.
    const r = checkVoice(
      "Rohan shows great potential and has room for improvement! Keep up the good work.",
    );
    expect(r.ok).toBe(false);
    expect(r.violations.length).toBeGreaterThanOrEqual(3);
    expect(r.violations.map((v) => v.rule)).toContain("exclamation-mark");
    expect(r.violations.map((v) => v.rule)).toContain("banned-phrase");
  });
});
