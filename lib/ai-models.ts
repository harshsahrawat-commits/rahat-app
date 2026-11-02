/**
 * The Claude model id and the efforts sent with it, in a single place to change
 * them, and TypeSafe's JEV model beside them. Imported by every Claude call
 * Rahat makes (among them the staff-kind proposal, `app/actions/setup-kinds.ts`,
 * the reading of a school's year planner, `lib/calendar/planner-reader.ts`, and
 * the rebuilding of a school's own report card,
 * `lib/documents/example-reader.ts`), so a model bump can't leave a caller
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
 * Sent with DEFAULT_MODEL when Rahat reads a school's year planner (the school
 * calendar flow): a page or three of dense dates, Saturday patterns and ranges
 * of Classes, where a misread date costs the admin a correction. "medium"
 * leaves room to think the dates through, below Sonnet 5.5's default "high",
 * which this one-page extraction does not need. Change it with the model.
 */
export const PLANNER_EFFORT = "medium";

/**
 * Sent with DEFAULT_MODEL when Rahat rebuilds a school's own report card as a
 * layout ("Show Rahat your card", lib/documents/example-reader.ts): a page or
 * a few of tables, merged cells and labels to match against Rahat's records,
 * where a wrong record costs the admin a correction and an unsure one must be
 * marked rather than guessed. "medium", as for the planner, leaves room to
 * think the card through below Sonnet 5.5's default "high". Change it with
 * the model.
 */
export const EXAMPLE_CARD_EFFORT = "medium";

/**
 * The JEV model that scores a notice's urgency (decision 6a; lib/jev/
 * system-one.ts). "jev-latest" is TypeSafe's own alias for its newest model
 * (API reference, read through Context7 on 29 October 2026). A confidence
 * floor tuned on one version does not carry to the next, so before JEV is
 * switched on for notices this is pinned to the versioned name that
 * answered the labelled bank (`npm run test:jev` prints it), and the bank is
 * run again before any later bump.
 */
export const JEV_MODEL = "jev-latest";
