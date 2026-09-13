/**
 * Voice-rule checker for AI parent-meeting remarks.
 *
 * Encodes the *mechanically checkable* rules from the SYSTEM_PROMPT in
 * `lib/draft-parent-remark.ts` — the hard "do not" rules and the
 * forbidden-phrase list. It deliberately does NOT judge the soft qualities
 * the prompt also asks for (calm, not patronising, not sentimental); those
 * need a human eye. The SKIP_LLM-gated live tests print the remark so a
 * human can make that final call.
 *
 * Pure and deterministic: unit-tested in CI (`draft-parent-remark-voice.test.ts`)
 * and reused by the live voice-drift tests against real model output.
 *
 * Keep BANNED_PHRASES in sync with the SYSTEM_PROMPT's FORBIDDEN PHRASES
 * section and the dramatic verbs its VOICE section bans.
 */

export type VoiceViolation = { rule: string; detail: string };
export type VoiceCheckResult = { ok: boolean; violations: VoiceViolation[] };

const BANNED_PHRASES = [
  // FORBIDDEN PHRASES list
  "shows great potential",
  "needs to apply themselves",
  "needs to apply himself",
  "needs to apply herself",
  "with the right effort",
  "room for improvement",
  "doing well overall",
  "academic performance",
  "is a bright student",
  "with parental support",
  "is making good progress",
  "keep up the good work",
  "came down", // also catches "came down to"
  "regular presence will matter",
  "regular attendance will matter",
  "consistent attendance will matter",
  "continued effort will",
  "will help going forward",
  "as more assessments come up",
  "more assessments to come",
  // dramatic verbs the VOICE section bans
  "plummeted",
  "surged",
  "jumped to",
];

// The SYSTEM_PROMPT targets 60 words. This guardrail flags genuine bloat,
// not normal run-to-run variance — a few words past the target is not voice
// drift — so it sits ~20% above the prompt target.
const WORD_COUNT_LIMIT = 72;
const MAX_SENTENCES = 3;

/**
 * Check a remark against the mechanically-verifiable voice rules. Returns
 * every violation found — an empty list means the remark is clean on the
 * checkable rules (the soft tone judgment is still a human's).
 */
export function checkVoice(remark: string): VoiceCheckResult {
  const violations: VoiceViolation[] = [];
  const lower = remark.toLowerCase();

  if (remark.includes("!")) {
    violations.push({ rule: "exclamation-mark", detail: "remark contains '!'" });
  }

  if (remark.includes("—") || remark.includes("–")) {
    violations.push({
      rule: "em-or-en-dash",
      detail: "remark contains an em or en dash",
    });
  }

  if (/\p{Extended_Pictographic}/u.test(remark)) {
    violations.push({ rule: "emoji", detail: "remark contains an emoji" });
  }

  for (const phrase of BANNED_PHRASES) {
    if (lower.includes(phrase)) {
      violations.push({ rule: "banned-phrase", detail: `"${phrase}"` });
    }
  }

  const digitOrdinal = remark.match(/\b\d+(?:st|nd|rd|th)\b/i);
  if (digitOrdinal) {
    violations.push({
      rule: "digit-ordinal",
      detail: `"${digitOrdinal[0]}" — spell ordinals as words`,
    });
  }

  const allCaps = remark.match(/\b[A-Z]{3,}\b/g);
  if (allCaps) {
    violations.push({ rule: "all-caps", detail: allCaps.join(", ") });
  }

  const wordCount = remark.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount > WORD_COUNT_LIMIT) {
    violations.push({
      rule: "too-long",
      detail: `${wordCount} words (guardrail limit ${WORD_COUNT_LIMIT}, prompt target 60)`,
    });
  }

  const sentenceCount = remark
    .split(/[.?]+/)
    .map((s) => s.trim())
    .filter(Boolean).length;
  if (sentenceCount > MAX_SENTENCES) {
    violations.push({
      rule: "too-many-sentences",
      detail: `${sentenceCount} sentences (max ${MAX_SENTENCES})`,
    });
  }

  return { ok: violations.length === 0, violations };
}
