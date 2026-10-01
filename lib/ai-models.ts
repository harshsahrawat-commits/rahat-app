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
 * The identity-form extractor's model — deliberately different from
 * DEFAULT_MODEL. Verified via the claude-api skill (2026-07-01): sonnet-4-6
 * lacks high-resolution vision and isn't on the structured-outputs support
 * list; this correctness-critical, image-grounded step uses the top vision
 * model. Cost is negligible (~3-5¢/doc).
 */
export const IDENTITY_FORM_MODEL = "claude-opus-4-8";

/**
 * The blind crop arbiter's model — the second, independent model read that
 * settles a token-text grounding disagreement (extraction) or a post-commit
 * fidelity doubt (`crop-fidelity.ts`) by reading ONLY the image region, never
 * the expected value or field name. Deliberately a SEPARATE constant from
 * IDENTITY_FORM_MODEL even though they point at the same id today: the extractor
 * and the arbiter must be swappable independently (a model bake-off is in
 * flight), and each is then a one-line change here.
 */
export const CROP_READ_MODEL = "claude-opus-4-8";

/**
 * Output cap for the parent-remark draft. Generous for a 2-3 sentence remark
 * plus a small facts_cited array; well under parse-roster's 16000 because the
 * output shape is bounded. The live voice test uses the same value, so the
 * route and the test can't drift.
 */
export const REMARK_MAX_TOKENS = 600;
