/**
 * Habits' work on Rahat's clock (migration 20261101120000_habits_nightly.sql;
 * docs/habits-plan.md, section 2): what /api/clock runs for habits each hour,
 * as service_role, beside memory's (lib/memory/clock.ts).
 *
 * One database function does the whole night: habits_nightly() summarises
 * every night not yet done for every current member of staff, oldest first,
 * up to the night before the last 1 a.m. in India; deletes raw visits older
 * than 90 days once nobody is behind; and removes a leaver's rows on the
 * seventh day after their last day. Each call is capped, so a large school or
 * a clock that was down for a while is caught up over several calls, and this
 * calls again while someone is still behind and the run has time left. Most
 * hours find nothing to do and cost one small call.
 *
 * Time: no call starts 45 seconds after habits' part began, nor after the
 * moment the route gives (stopBy), which keeps the whole run inside the
 * route's three minutes however long memory's part took.
 *
 * Counts only, never a name or an id. Nothing here throws: a failed call is
 * counted and logged, and the next hour tries again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

/** Nights one call may summarise: a few seconds of work, well inside the run. */
export const NIGHTS_PER_CALL = 500;

/** How long habits keeps calling, from its start; memory's work comes first. */
export const HABITS_BUDGET_MS = 45_000;

export type HabitsClockCounts = {
  /** Person-nights summarised, and the people they belonged to. */
  nights: number;
  people: number;
  /** People still behind when the run stopped: the next hour goes on. */
  behind: number;
  visitsDeleted: number;
  leaversRemoved: number;
  /** Calls to habits_nightly() made, and those that failed. */
  calls: number;
  callsFailed: number;
};

export type HabitsClockOptions = {
  now?: () => number;
  budgetMs?: number;
  /** No call starts at or after this moment (ms), whatever is left of the budget. */
  stopBy?: number;
};

export async function runHabitsClock(db: Db, options: HabitsClockOptions = {}): Promise<HabitsClockCounts> {
  const now = options.now ?? Date.now;
  const deadline = Math.min(now() + (options.budgetMs ?? HABITS_BUDGET_MS), options.stopBy ?? Infinity);
  const counts: HabitsClockCounts = {
    nights: 0,
    people: 0,
    behind: 0,
    visitsDeleted: 0,
    leaversRemoved: 0,
    calls: 0,
    callsFailed: 0,
  };

  // Each call goes on where the last stopped; stop when nobody is behind,
  // when a call fails or summarises nothing, or when the time is up. The time
  // is checked before each call, the first included.
  for (;;) {
    if (now() >= deadline) return counts;
    counts.calls += 1;
    const { data, error } = await db.rpc("habits_nightly", { p_max: NIGHTS_PER_CALL });
    if (error) {
      counts.callsFailed += 1;
      console.error("[clock] habits_nightly failed:", error.code, error.message);
      return counts;
    }
    const r = readCounts(data);
    counts.nights += r.nights;
    counts.people += r.people;
    counts.visitsDeleted += r.visitsDeleted;
    counts.leaversRemoved += r.leaversRemoved;
    counts.behind = r.behind;
    if (r.behind === 0 || r.nights === 0) return counts;
  }
}

/**
 * The run's outcome for clock_runs, the same three words as memory's. A run
 * left no time to call at all is partial: nothing failed, and the next hour
 * goes on.
 */
export function habitsOutcome(counts: HabitsClockCounts): "ok" | "partial" | "failed" {
  if (counts.callsFailed > 0) return counts.nights > 0 ? "partial" : "failed";
  if (counts.calls === 0) return "partial";
  return counts.behind > 0 ? "partial" : "ok";
}

/** The function's answer, read defensively: a missing count is none. */
function readCounts(data: unknown) {
  const o = typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
  const n = (key: string) => (typeof o[key] === "number" ? (o[key] as number) : 0);
  return {
    nights: n("nights"),
    people: n("people"),
    behind: n("behind"),
    visitsDeleted: n("visitsDeleted"),
    leaversRemoved: n("leaversRemoved"),
  };
}
