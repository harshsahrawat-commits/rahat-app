// The pass marks a guess must reach, person by person, before Rahat lets it
// change what a person sees (decision 8 of docs/habits-plan.md, agreed with
// the owner on 20 October 2026; the habits brief's gate, 31 October 2026).
//
// The nightly summary keeps each guess's silent score in
// habit_summaries.scores (migration 20261101120000_habits_nightly.sql): how
// many occasions there were, how many the habit got right, how many plain
// recency did, and the first and last night with one. A guess that changes
// what leads or what a picker opens on, the pre-fill by habit and the
// tie-break in "Waiting for you", shows for a person only once it is right on
// at least 80% of at least 20 occasions spread over three weeks, and right
// more often than plain recency; once the person has put it back twice, on
// 90% (the plan: "after two reversals of the same slot that person's bar for
// it rises"). The nightly summary applies the same mark itself
// (habits_passes()) when it switches a guess on. A suggested Quick link has
// its own bar, half the days (habits_link_scores).
//
// Pure, so the simulated school year holds the database to the same rule.

export const MIN_OCCASIONS = 20;
/** First to last occasion at least two weeks apart: occasions in three weeks. */
export const MIN_SPAN_DAYS = 14;

/** A guess's silent score, as the nightly summary keeps it. */
export type GuessScore = {
  occasions: number;
  right: number;
  recency: number;
  /** The first and last night with an occasion, YYYY-MM-DD. */
  first?: string;
  last?: string;
};

/** A score with one night's occasions added, as habits_tally() adds them. */
export function tally(score: GuessScore | undefined, night: string, occasions: number, right: number, recency: number): GuessScore {
  const base = score ?? { occasions: 0, right: 0, recency: 0 };
  if (occasions === 0) return base;
  return {
    occasions: base.occasions + occasions,
    right: base.right + right,
    recency: base.recency + recency,
    first: base.first ?? night,
    last: night,
  };
}

/**
 * Whether a score, as read from a summary, has passed; strict once the person
 * has put the guess back twice. Anything unreadable has not.
 */
export function guessPasses(score: unknown, strict = false): boolean {
  if (typeof score !== "object" || score === null) return false;
  const s = score as Partial<GuessScore>;
  const { occasions, right, recency, first, last } = s;
  if (typeof occasions !== "number" || typeof right !== "number" || typeof recency !== "number") return false;
  if (typeof first !== "string" || typeof last !== "string") return false;
  const span = (Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000;
  // 80% (90% when strict) in whole numbers, so 28 of 35 passes.
  return occasions >= MIN_OCCASIONS && span >= MIN_SPAN_DAYS && right * 10 >= occasions * (strict ? 9 : 8) && right > recency;
}
