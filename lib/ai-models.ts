/**
 * The Claude model id and the efforts sent with it, in a single place to change
 * them, with TypeSafe's JEV model beside them. Rahat uses Anthropic's models
 * alone, with no backup from another vendor (the owner, 10 November 2026). Imported by every Claude call Rahat makes (among them the staff-kind
 * proposal, `app/actions/setup-kinds.ts`, the reading of a school's year
 * planner, `lib/calendar/planner-reader.ts`, and the rebuilding of a school's
 * own report card, `lib/documents/example-reader.ts`, and the reading of its
 * letterhead, `lib/documents/letterhead-reader.ts`), so a model bump can't
 * leave a caller silently on the old id.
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
 * Sent with DEFAULT_MODEL when Rahat reads the layout of a school's student
 * list for its onboarding case (lib/adapting/student-layout-reader.ts; the
 * owner's answer 4a of 24 November 2026): which row holds the headings, what
 * each column holds and which Class some words are, where Rahat's code could
 * not tell. "medium", as the year planner: a few dozen rows to think
 * through, where a wrong column costs the Rahat team a correction, and code
 * checks every answer against the sheet. To be measured on the reader's
 * made-up lists before it is changed (`npm run layouts:read`).
 */
export const LIST_LAYOUT_EFFORT = "medium";

/**
 * Sent with DEFAULT_MODEL when Rahat reads a board circular for a school's
 * principal (lib/board-circulars/reader.ts; the owner, 31 October 2026): a
 * page or few of a CBSE circular into two plain lines, a short account and
 * the sentence that gives its last date, copied. "low", as for the kinds'
 * proposals: a short, well-defined reading, a few a week for every school at
 * once. To be measured on the bank of past circulars (`npm run
 * circulars:read`) before it is changed.
 */
export const CIRCULAR_EFFORT = "low";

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
 * about once per stage, at set-up. Thinking is always on for Opus 5.5:
 * EXAMPLE_CARD_EFFORT is the one control for how much it thinks (Anthropic's
 * migration guide for Opus 5.5, read through the claude-api skill on
 * 3 November 2026).
 */
export const EXAMPLE_CARD_MODEL = "claude-opus-5-5";

/**
 * Sent with EXAMPLE_CARD_MODEL when Rahat rebuilds a school's own report card.
 * "low": Anthropic's advice for Opus 5.5 is to start at its default, "medium",
 * and measure the level beside it. On 3 November 2026 Opus read the same three
 * made-up cards at "low" (`CARD_READING_EFFORT=low npm run cards:read`) and
 * matched its "medium" readings: the same tables, merged cells, records and
 * places left for the admin, nothing invented or copied, a column width or
 * two a point apart. Where they differed, low was the more faithful: it kept
 * the line under the school's header, and read the photo the way it read the
 * PDF. It was a third faster (19 s a card against 28 s) and 18% cheaper
 * (US$0.08 a card against US$0.10). The admin checks every draft before it is
 * used. Measure again before changing the model or the instructions.
 */
export const EXAMPLE_CARD_EFFORT = "low";

/**
 * The models the by-hand reading of made-up cards compares (`npm run
 * cards:read`, lib/documents/example-reader.live.test.ts), so the owner can
 * choose the card's model from what each got right, how long it took and
 * what it cost (the owner, 3 November 2026: discuss "which model should be
 * used ... depending on the requirement of the task"). Claude Opus 5.5 is the
 * current Opus and Claude Fable 5.1 Anthropic's most capable model, strongest
 * on dense tables in PDFs and blurry or noisy pictures (the claude-api
 * skill's models overview and migration guide, read 3 November 2026). Each
 * was sent "medium" in that comparison (`CARD_READING_EFFORT=medium` repeats
 * it), and all three take an effort. The owner picked
 * EXAMPLE_CARD_MODEL from the report; the list stays so a later model can be
 * compared the same way.
 */
export const EXAMPLE_CARD_CANDIDATES = [DEFAULT_MODEL, "claude-opus-5-5", "claude-fable-5-1"] as const;

/**
 * The model that rebuilds the school's other documents as layouts ("Show
 * Rahat your document", lib/documents/example-reader.ts): a certificate, a
 * letter, a circular or a form, read the way a report card is read, on the
 * card's model and effort. The owner chose it from the paid comparison on
 * six made-up documents (EXAMPLE_DOCUMENT_CANDIDATES) on 3 November 2026:
 * both models placed every record, Opus 5.5 at low made no mistakes where
 * Sonnet 5.5 at medium made two (a letter's date, the date beside a
 * parent's signature), at about 6 US cents a document against 3, and a
 * school reads each of its documents once (report:
 * https://claude.ai/artifact/NJFGjNfNkQqQ6ZHKQMHyto).
 */
export const EXAMPLE_DOCUMENT_MODEL: string = EXAMPLE_CARD_MODEL;

/** Sent with EXAMPLE_DOCUMENT_MODEL: the card's effort, as compared. */
export const EXAMPLE_DOCUMENT_EFFORT = EXAMPLE_CARD_EFFORT;

/**
 * The models the by-hand reading of made-up documents compares, each at its
 * own effort (document-reader.live.test.ts): Opus 5.5 at the low effort it
 * reads cards at, and Sonnet 5.5 at the medium effort it reads letterheads
 * at (the owner's answer 3a of 3 November 2026).
 */
export const EXAMPLE_DOCUMENT_CANDIDATES = [
  { model: DEFAULT_MODEL, effort: "medium" },
  { model: "claude-opus-5-5", effort: "low" },
] as const;

/**
 * The model that reads a school's own document or photo into findings for its
 * onboarding case file (lib/adapting/document-reader.ts): the staff handbook,
 * a circular, a rota, a page of a register. Opus 5.5 at low, as the plan
 * proposes (docs/adapting-plan.md, section 7), because it reads the school's
 * own report card and other documents faithfully from a PDF or a phone photo
 * (EXAMPLE_DOCUMENT_MODEL above). A proposal until the rehearsal on NextGen's
 * documents (the plan's A8) settles it with the owner; no paid reading has
 * run on it yet.
 */
export const CASE_DOCUMENT_MODEL: string = EXAMPLE_DOCUMENT_MODEL;

/** Sent with CASE_DOCUMENT_MODEL: the documents' effort, until the rehearsal measures it. */
export const CASE_DOCUMENT_EFFORT = EXAMPLE_DOCUMENT_EFFORT;

/**
 * The model of the nightly run of a school's onboarding (lib/adapting/night.ts):
 * each night of week one it reads the day's new answers and notes beside
 * everything the case already holds, sorts what it learned, lists the
 * contradictions and writes the next day's questions. Opus 5.5, as the plan
 * proposes (docs/adapting-plan.md, section 7): it is the careful step, nobody
 * is waiting for it, and it goes through Message Batches, which cost half the
 * usual price (Anthropic's batch processing page, read through the claude-api
 * skill on 24 November 2026). A proposal until the rehearsal on NextGen's
 * documents (the plan's A8) settles it with the owner; no paid run has used it
 * yet.
 */
export const NIGHTLY_RUN_MODEL = "claude-opus-5-5";

/**
 * Sent with NIGHTLY_RUN_MODEL. "high", as the plan proposes: connecting a
 * week of answers and finding where they disagree is the thinking the run is
 * for. Opus 5.5 defaults to "medium", so it is set here; the rehearsal
 * measures it.
 */
export const NIGHTLY_RUN_EFFORT = "high";

/**
 * The model of the fortnightly review of Feedback and ideas
 * (lib/feedback/review.ts; docs/adapting-plan.md, section 5.8, F2): every two
 * weeks it reads what staff and parents at every school sent the Rahat team,
 * puts alike pieces together across schools and gives each group a first
 * look. The nightly run's model, as the plan proposes: like the night it
 * connects many people's words and nobody is waiting for it, so it goes
 * through Message Batches at half the usual price. A proposal to test with the
 * owner; no paid run has used it yet.
 */
export const FEEDBACK_REVIEW_MODEL: string = NIGHTLY_RUN_MODEL;

/** Sent with FEEDBACK_REVIEW_MODEL: "high", as the nightly run, until the owner's test settles it. */
export const FEEDBACK_REVIEW_EFFORT = NIGHTLY_RUN_EFFORT;

/**
 * The model that reads a school's letterhead from a picture of its own paper
 * ("Read it from your paper", lib/documents/letterhead-reader.ts): the name
 * and up to three lines, the nearest of three layouts and four fonts, and a
 * box around each logo, which Rahat cuts out of the same picture. A short
 * answer from the top of one page, read about once per school. Sonnet 5.5
 * (DEFAULT_MODEL), the owner's pick on 3 November 2026 from the by-hand
 * comparison below ("test in reality how each model would play out and then
 * decide"): over eight made-up pages in two rounds it was the only model
 * right on every page, with the closest logo boxes and the quickest answers,
 * at about US$0.01 a reading. Haiku 5.5 failed the page with no letterhead;
 * Opus 5.5 took the Hindi page's font and its Hindi name wrongly, at more
 * than twice the price.
 */
export const LETTERHEAD_MODEL = DEFAULT_MODEL;

/**
 * Sent with LETTERHEAD_MODEL. "medium", below Sonnet 5.5's default "high",
 * is the level all three models were compared at. "low" is not tried: at
 * medium Sonnet writes about 190 tokens a reading, and most of a reading's
 * cost is the page picture it reads, which effort does not change, so low
 * could save a fifth of a US cent at most.
 */
export const LETTERHEAD_EFFORT = "medium";

/**
 * The models the by-hand reading of made-up letterheads compares (`npm run
 * letterheads:read`, lib/documents/letterhead-reader.live.test.ts): Claude
 * Haiku 5.5, the fast low-cost model for extraction, Sonnet 5.5 and Opus 5.5,
 * which reads the school's report cards. All three read pictures on the same
 * high-resolution tier, so a box each answers is in the picture's own pixels
 * (lib/ai-vision.ts).
 */
export const LETTERHEAD_CANDIDATES = ["claude-haiku-5-5", DEFAULT_MODEL, "claude-opus-5-5"] as const;

/**
 * The model that writes Rahat's plan for a long leave
 * (lib/leave/rahat-plan-writer.ts; the owner's answer F-279 of 5 December
 * 2026): one call for each plan, read by whoever approves the leave and
 * whoever arranges substitutions. The owner chose Opus 5.5 on 22 December
 * 2026 from the results on the made-up schools (`npm run leave-plan:bank`):
 * on the harder leaves it got every line right, where Sonnet 5.5 missed three
 * of 32 and once gave no plan, for about the same cost. It is
 * switched on; LONG_LEAVE_PLAN=off stops it (lib/feature-flags.ts).
 */
export const LONG_LEAVE_PLAN_MODEL: string = "claude-opus-5-5";

/** Sent with LONG_LEAVE_PLAN_MODEL, as above. */
export const LONG_LEAVE_PLAN_EFFORT = "medium";

/** What the test compares, beside the plan by rules. */
export const LONG_LEAVE_PLAN_CANDIDATES = [
  { model: DEFAULT_MODEL, effort: "medium" },
  { model: "claude-opus-5-5", effort: "low" },
  { model: "claude-opus-5-5", effort: "medium" },
] as const;

/**
 * The model that sorts a leaving member of staff's working files to the
 * parts of her work (lib/leaving/file-sort.ts; docs/leaving-plan.md, Part
 * 11): for each file, the part it mainly serves and any passage another
 * part's new holder must have. Sonnet 5.5 (DEFAULT_MODEL), approved by the
 * owner on 12 December 2026 after two test rounds on his Mac with it at
 * FILE_SORT_EFFORT: 60 of 60 files to the right part, 33 of 33 hidden
 * passages found, one harmless extra line, at about US$0.005 a file (`npm
 * run files:sort`). Measure on that bank before changing it.
 */
export const FILE_SORT_MODEL = DEFAULT_MODEL;

/**
 * Sent with FILE_SORT_MODEL. "medium" rather than "low": a wrong guess sends
 * a file, which can name children, to the wrong colleague, and a file can be
 * several pages long. The level both test rounds ran at.
 */
export const FILE_SORT_EFFORT = "medium";

/**
 * The model that works out which child a teacher meant by a name the speech
 * service wrote wrongly (lib/speech/meant.ts). The owner chose Opus 5.5 on
 * 22 December 2026 from the test on the bank of names (`npm run
 * heard-names:bank`): 98 of 100 right and no wrong child, against 94 for
 * Sonnet 5.5 and Haiku 5.5. The choice switches nothing on: HEARD_NAMES stays
 * off until the owner says so.
 */
export const HEARD_NAME_MODEL: string = "claude-opus-5-5";

/** Sent with HEARD_NAME_MODEL. "low", as in that test: the teacher is looking at the line, and the answer is a number or two. */
export const HEARD_NAME_EFFORT: "low" | "medium" | "high" = "low";

/** The models the test compares, each at "low": the 5.5 generation alone (the owner, 22 December 2026). */
export const HEARD_NAME_CANDIDATES = ["claude-haiku-5-5", DEFAULT_MODEL, "claude-opus-5-5"] as const;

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
 * US dollars per million tokens for the prompt cache, beside MODEL_PRICES:
 * a write to the five-minute cache (Rahat's default) and a read from it.
 * Anthropic's pricing page, read through Context7 on 4 November 2026: a
 * Sonnet 5.5 or Opus 5.5 cache read costs a twentieth of its input price,
 * a Haiku 5.5 one a tenth. Only the models the Rahat bar can run are listed,
 * and its tests check each has an entry.
 */
export const CACHE_PRICES: Record<string, { write: number; read: number }> = {
  "claude-haiku-5-5": { write: 0.125, read: 0.01 },
  "claude-sonnet-5-5": { write: 2.5, read: 0.1 },
  "claude-opus-5-5": { write: 5, read: 0.2 },
};

/**
 * The Rahat bar's model: Sonnet 5.5, for every question at RAHAT_BAR_EFFORT
 * since the owner's pick of 6 November 2026, after the race ("Send every
 * question straight to Sonnet 5.5"; docs/rahat-bar.md, decision 14;
 * lib/agent/router.ts, `fixedPick`). Before then the router picked it for
 * counting and comparing, jobs and long questions, and the race's
 * contestants still do. Anthropic's effort advice for Sonnet 5.5, read
 * through Context7 on 4 November 2026: "for multistep tool use, start with
 * medium", and "for chat and other latency-sensitive work, start with medium
 * or low". The model is kept for the whole chat (the owner's answer 5).
 */
export const RAHAT_BAR_MODEL = DEFAULT_MODEL;

/** Sent with RAHAT_BAR_MODEL for every question of the bar's, as above. */
export const RAHAT_BAR_EFFORT = "medium";

/**
 * The Rahat bar's light model, for a chat whose first question asked one
 * fact ("is Aarav here today?"): Claude Haiku 5.5, at "low" (the router's
 * table). Since 6 November 2026 the bar sends no question to it; the race's
 * contestants still do, and a chat begun on it moves up to Sonnet. The claude-api skill's models overview, read on 4 November 2026:
 * the current Haiku, "the fast, low-cost model for high-volume,
 * latency-sensitive work such as classification, routing, extraction", with
 * adaptive thinking on by default and effort from low to max; its per-message
 * effort, which keeps the cache, works only with thinking on, which Rahat
 * never turns off. A chat that began on it and then needs more moves up to
 * Sonnet for the rest of the chat (#620).
 */
export const RAHAT_BAR_LIGHT_MODEL = "claude-haiku-5-5";

/**
 * Opus 5.5, raced at "low" as contestant 4 (the Rahat bar plan, "The race";
 * lib/agent/race.ts): the strongest model, to show what it would add for its
 * price. It stays out of the bar itself unless the owner picks it from the
 * race's report (the router's table, 4 November 2026). The same id as
 * EXAMPLE_CARD_MODEL above, with its prices in both tables.
 */
export const RAHAT_BAR_RACE_OPUS = "claude-opus-5-5";

/**
 * The baseline for the two yes-or-no checks before a teacher's kept answer
 * is given to another parent (capability 3, R13; lib/requests/standing-checks.ts):
 * Sonnet 5.5 at "low", run side by side with JEV on the labelled bank, which
 * picks (the owner's answer 7a, 9 November 2026:
 * "JEV against Sonnet 5.5 at low, the bank picks"). Two short yes-or-no
 * answers need little thinking, which "low" keeps short.
 */
export const STANDING_CHECK_MODEL = DEFAULT_MODEL;

/** Sent with STANDING_CHECK_MODEL, as above. */
export const STANDING_CHECK_EFFORT = "low";

/**
 * The baseline for the seven yes-or-no questions about a note on a child's
 * record, from which Rahat decides whether the child's parents hear of it:
 * directly, through the writer, or never (memory's "tell the parent";
 * lib/memory/tell-parent.ts): Sonnet 5.5 at "low", run side by side with JEV
 * on the labelled bank of notes, which picks (the owner's answer 7a,
 * 9 November 2026, which names "should this note reach the parent?" among
 * the yes-or-no checks). Short yes-or-no answers need little thinking.
 */
export const TELL_PARENT_CHECK_MODEL = DEFAULT_MODEL;

/** Sent with TELL_PARENT_CHECK_MODEL, as above. */
export const TELL_PARENT_CHECK_EFFORT = "low";

/**
 * Rahat's short lines repeating a note for the record on a child's memory
 * page (the owner, 14 December 2026; lib/memory/note-lines.ts): Sonnet 5.5
 * at "medium", the plan's choice, since a line must say only what the note
 * says, in fewer words, which takes some care. Measured on the bank of
 * notes and wrong guesses (lib/memory/note-lines-bank.ts) before it is
 * switched on.
 */
export const NOTE_LINES_MODEL = DEFAULT_MODEL;

/** Sent with NOTE_LINES_MODEL, as above. */
export const NOTE_LINES_EFFORT = "medium";

/**
 * The JEV model every caller asks (lib/jev/system-one.ts): a notice's urgency
 * (decision 6a, lib/notices/level.ts) and a saved note's promise
 * (lib/memory/promise-reader.ts). Pinned to the versioned name that answered
 * the labelled notices on 9 November 2026 (`npm run test:jev`: 84 of 84
 * answers from jev-1.14.0; the promise runs of 1 November were answered by
 * the same version), because thresholds set on one version do not
 * carry to the next. "jev-latest" is TypeSafe's moving alias, and versioned
 * names are accepted whether or not the models list shows them (TypeSafe's
 * "Models" and API reference, read through Context7 on 9 November 2026).
 * Before a later bump, both banks run again (`npm run test:jev`,
 * `npm run test:jev:promises`).
 */
export const JEV_MODEL = "jev-1.14.0";

/**
 * The speech-to-text model Rahat listens through (lib/speech/sarvam.ts): a
 * service that only writes down what a teacher says, while Claude does all
 * the thinking (the owner's answer 1a, 14 November 2026). Sarvam alone, the
 * owner's choice the same day. Saaras v4 is Sarvam's latest and recommended
 * model, reads Indian English ("en-IN"), and is the only one that can be told
 * the names on the page (up to 50 "keyterms"); Rahat sends it a teacher's
 * speech a piece at a time through Sarvam's one-request speech-to-text, at
 * ₹0.49 a minute before GST (Sarvam's REST, realtime streaming, models and
 * pricing pages, read 14 November 2026). Measured on the voice trial
 * (`npm run speech:trial`) before it is relied on, and again before any
 * change.
 */
export const SPEECH_MODEL = "saaras:v4";
