/**
 * The Claude model id, the effort sent with it and the one shared generation
 * cap, in a single place to change them. Imported by Rahat's one model call
 * today (the staff-kind proposal, `app/actions/setup-kinds.ts`) AND by the
 * remark-draft live test, so a model bump can't leave a caller or test
 * silently on the old id.
 *
 * Never invent a model id here — verify against the claude-api skill /
 * Anthropic docs before changing a value.
 */

/**
 * Default model for the permissions Rahat proposes for a school's new kind of
 * staff account. Claude Sonnet 5.5 is the current Sonnet (Anthropic's models
 * overview, 26 October 2026, lists Sonnet 4.6 as legacy): a fraction of Opus
 * cost for well-defined structured extraction.
 */
export const DEFAULT_MODEL = "claude-sonnet-5-5";

/**
 * Sent with DEFAULT_MODEL as `output_config.effort`. Sonnet 5.5 thinks before
 * it answers unless told otherwise, where Sonnet 4.6 did not; at "low" it
 * skips thinking on most simple requests, which keeps these short structured
 * answers as quick as they were. Any thinking it does still counts toward
 * `max_tokens`, so each caller leaves room for it. Change it with the model.
 */
export const DEFAULT_EFFORT = "low";

/**
 * Output cap for the parent-remark draft. No screen drafts remarks today: the
 * drafter (`lib/draft-parent-remark.ts`) and its tone check are kept for the
 * remarks flow (`docs/build-plan.md`, section 4.1), and only the live voice
 * test calls the model with them. Room for a 2-3 sentence remark and a small
 * facts_cited array, plus any brief thinking.
 */
export const REMARK_MAX_TOKENS = 1500;
