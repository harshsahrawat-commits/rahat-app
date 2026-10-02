/**
 * The Claude model ids (and the one shared generation cap) used across the
 * app — a single place to change them, imported by every model call (the two
 * API routes, the staff-kind proposal, and the form reader's three calls) AND
 * by their tests, so a model bump can't leave a caller or test silently on the
 * old id.
 *
 * Never invent a model id here — verify against the claude-api skill /
 * Anthropic docs before changing a value.
 */

/**
 * Default model for the three text AI features (roster parse, parent-meeting
 * remark, and the permissions Rahat proposes for a school's new kind of staff
 * account). Sonnet 4.6 is the V1 sweet spot for well-defined structured
 * extraction: a fraction of Opus cost at virtually identical quality on
 * schema-shaped tasks.
 */
export const DEFAULT_MODEL = "claude-sonnet-4-6";

/**
 * Output cap for the parent-remark draft. Generous for a 2-3 sentence remark
 * plus a small facts_cited array; well under parse-roster's 16000 because the
 * output shape is bounded. The live voice test uses the same value, so the
 * route and the test can't drift.
 */
export const REMARK_MAX_TOKENS = 600;
