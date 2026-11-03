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
 * The model that rebuilds a school's own report card as a layout ("Show Rahat
 * your card", lib/documents/example-reader.ts): Claude Opus 5.5, the owner's
 * pick (3 November 2026: "lets go with opus then") after Sonnet 5.5, Opus 5.5
 * and Fable 5.1 each read the same three made-up cards (`npm run
 * cards:read`). All three placed every record and copied nothing about the
 * child; Opus rebuilt the cards most faithfully (the card's own column
 * widths, the printed year as the session, nothing invented) and read the
 * phone photo as well as the PDF, at about US$0.10 and half a minute a card.
 * Fable cost 2.5 times as much and misread a table in the photo; Sonnet
 * squeezed columns and kept the year as fixed words. A school reads a card
 * about once per stage, at set-up.
 */
export const EXAMPLE_CARD_MODEL = "claude-opus-5-5";

/**
 * Sent with EXAMPLE_CARD_MODEL when Rahat rebuilds a school's own report card:
 * a page or a few of tables, merged cells and labels to match against Rahat's
 * records, where a wrong record costs the admin a correction and an unsure
 * one must be marked rather than guessed. "medium", as for the planner,
 * leaves room to think the card through below the model's default "high";
 * the comparison above ran at it. Change it with the model.
 */
export const EXAMPLE_CARD_EFFORT = "medium";

/**
 * The models the by-hand reading of made-up cards compares (`npm run
 * cards:read`, lib/documents/example-reader.live.test.ts), so the owner can
 * choose the card's model from what each got right, how long it took and
 * what it cost (the owner, 3 November 2026: discuss "which model should be
 * used ... depending on the requirement of the task"). Claude Opus 5.5 is the
 * current Opus and Claude Fable 5.1 Anthropic's most capable model, strongest
 * on dense tables in PDFs and blurry or noisy pictures (the claude-api
 * skill's models overview and migration guide, read 3 November 2026). Each is
 * sent EXAMPLE_CARD_EFFORT, which all three take. The owner picked
 * EXAMPLE_CARD_MODEL from the report; the list stays so a later model can be
 * compared the same way.
 */
export const EXAMPLE_CARD_CANDIDATES = [DEFAULT_MODEL, "claude-opus-5-5", "claude-fable-5-1"] as const;

/**
 * US dollars per million tokens in and out, for the cost the by-hand checks
 * report (the same overview, 3 November 2026; Haiku 5.5's price is for
 * prompts of 100,000 tokens or fewer, which every Rahat reading is).
 */
export const MODEL_PRICES: Record<string, { in: number; out: number }> = {
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-opus-5-5": { in: 4, out: 20 },
  "claude-fable-5-1": { in: 10, out: 50 },
};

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
