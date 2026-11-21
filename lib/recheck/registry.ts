/**
 * The re-check registry (docs/recheck.md; docs/groundwork-plan.md, 3.3):
 * for each thing Rahat arranges, what it stands on, and what happens when
 * that changes. One of three answers:
 *
 * - "ask": whoever owns the arrangement gets one card naming the change and
 *   the step proposed, with Keep beside it. Nothing changes until they
 *   press one. Taking the change back withdraws the cards nobody answered,
 *   and offers back what was called off.
 * - "note": nothing needs doing, but the owner is told.
 * - "recount": Rahat only counts or shows it, and already reads the change
 *   each time, so no card is raised.
 *
 * Each entry names its finder: where "what of mine stands on this change?"
 * is answered from the flow's own records, so nothing keeps a second copy.
 * A flow built later adds its rows here in the pull request that builds it,
 * and registry.test.ts holds every "ask" row to the cards the database can
 * raise. C1 registers the first: a cover on a day the calendar closes.
 *
 * Pure: no Supabase, no React.
 */

/** What changed: a day of the school calendar. A Section and a person come with C3 and C4. */
export type RecheckChange = "day";

/** The step a card proposes, and the reverse once the change is taken back. */
export type RecheckStep = "call_off" | "put_back";

export type RecheckAnswer = "ask" | "note" | "recount";

export type RecheckEntry = {
  /** The arrangement, in a word: "cover". */
  flow: string;
  change: RecheckChange;
  answer: RecheckAnswer;
  /** For "ask": the step proposed while the change holds, and the one offered once it is taken back. */
  steps?: { proposed: RecheckStep; reverse: RecheckStep | null };
  /** For "ask" and "note": who is told. */
  owner: string | null;
  /** Where the flow's own records are read for what stands on the change. */
  finder: string;
};

export const RECHECKS: readonly RecheckEntry[] = [
  {
    flow: "cover",
    change: "day",
    answer: "ask",
    steps: { proposed: "call_off", reverse: "put_back" },
    owner: "whoever arranges cover for the lesson's Section (the Arrangement in-charge, or the principal)",
    finder: "recheck_covers(), migration 20261121150000, run when the calendar changes and hourly on Rahat's clock",
  },
  {
    flow: "covers counted this month",
    change: "day",
    answer: "recount",
    owner: null,
    finder: "coversTaught(), lib/timetable/cover-count.ts: a cover of a lesson the school does not teach that day is not counted",
  },
  {
    flow: "the bell's two school days",
    change: "day",
    answer: "recount",
    owner: null,
    finder: "inSchoolDays(), lib/waiting/items.ts: the window is counted in the school's own days",
  },
];

/** The registered entry for a flow and a change, if any. */
export function recheckFor(flow: string, change: RecheckChange): RecheckEntry | null {
  return RECHECKS.find((r) => r.flow === flow && r.change === change) ?? null;
}
