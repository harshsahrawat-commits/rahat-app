/**
 * Rahat's clock as the admin sees it on School set-up (should-have a13;
 * docs/memory.md, section 8; docs/operations.md, "Rahat's clock"). The clock
 * runs at seven minutes past every hour and does the work that waits for a
 * time, such as the night's checks and clearing what Rahat keeps only for a
 * while. Each run is a row of clock_runs, and the
 * admin reads the two times that matter through clock_last_run(): when a run
 * last started, and when one last finished all its work.
 *
 * One line says which of four states it is in:
 *   - running: a run started and one finished all its work in the last three hours;
 *   - behind: runs still start, but none has finished its work in three hours
 *     (each stopped part-way, so work is waiting);
 *   - stopped: no run has started in three hours;
 *   - never: no run has started yet (the clock is not set up).
 * Three hours, not one, so a single slow or missed hour never alarms anyone:
 * the next run picks the work up.
 *
 * Only the admin sees it (clock_last_run answers nobody else), and it is a
 * line on School set-up, never an item in "Waiting for you": the admin cannot
 * restart the clock herself, so the line tells her and leads to "Tell Rahat",
 * the Feedback and ideas box the Rahat team reads.
 *
 * Pure: no Supabase, no React.
 */

import { whenInSentence } from "@/lib/agent/cards";

/** After this long without a run, or without a finished one, the clock is no longer running well. */
export const CLOCK_LATE_HOURS = 3;

const LATE_MS = CLOCK_LATE_HOURS * 60 * 60 * 1000;

/** What clock_last_run() answers: either time is null before the clock has run. */
export type ClockTimes = { lastOkAt: string | null; lastRunAt: string | null };

export type ClockState =
  | { kind: "running"; lastRunAt: string }
  | { kind: "behind"; lastRunAt: string; lastOkAt: string | null }
  | { kind: "stopped"; lastRunAt: string }
  | { kind: "never" };

/** Which state the clock is in at `now`. */
export function clockState({ lastOkAt, lastRunAt }: ClockTimes, now: Date): ClockState {
  if (!lastRunAt) return { kind: "never" };
  const at = now.getTime();
  if (at - new Date(lastRunAt).getTime() > LATE_MS) return { kind: "stopped", lastRunAt };
  if (!lastOkAt || at - new Date(lastOkAt).getTime() > LATE_MS) return { kind: "behind", lastRunAt, lastOkAt };
  return { kind: "running", lastRunAt };
}

/** The words of the clock's line (plain apostrophes, sentence case). */
export const CLOCK_WORDS = {
  label: "Rahat's clock",
  /** What it does, shown when it is not running well. */
  does: "Every hour it does the work that waits for a time, such as the night's checks and clearing what Rahat keeps only for a while. That work waits until it runs again.",
  /** The way to tell the Rahat team: the Feedback and ideas box. */
  tell: "Tell Rahat",
} as const;

/** The state in one sentence: "Running. Last ran today at 3:07 pm." */
export function clockLine(state: ClockState, now: Date): string {
  switch (state.kind) {
    case "running":
      return `Running. Last ran ${whenInSentence(state.lastRunAt, now)}.`;
    case "behind":
      return state.lastOkAt
        ? `Behind. It last ran ${whenInSentence(state.lastRunAt, now)}, but last finished its work ${whenInSentence(state.lastOkAt, now)}.`
        : `Behind. It last ran ${whenInSentence(state.lastRunAt, now)}, but no run has finished its work yet.`;
    case "stopped":
      return `Stopped. It last ran ${whenInSentence(state.lastRunAt, now)}.`;
    case "never":
      return "Not started yet.";
  }
}

/** The answer of clock_last_run(), one row for the admin and none for anyone else, as times. */
export function clockTimes(rows: readonly { last_ok_at: string | null; last_run_at: string | null }[] | null): ClockTimes {
  const row = rows?.[0];
  return { lastOkAt: row?.last_ok_at ?? null, lastRunAt: row?.last_run_at ?? null };
}
