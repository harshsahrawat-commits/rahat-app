/**
 * Re-checking covers on Rahat's clock (docs/recheck.md; migration
 * 20261121150000): what /api/clock runs each hour, as service_role.
 *
 * The cards are raised the moment the calendar changes, by the calendar's
 * own triggers. The hour's call, recheck_all(), is the safety net and the
 * tidying: it closes the cards whose period passed unanswered or whose cover
 * ended another way, withdraws a Put back once someone covers the lesson,
 * its teacher is back or no longer teaches it, or it is no longer taught that
 * day, and raises any card a change made with the triggers off would have
 * raised. Counts only.
 *
 * Nothing here throws: a failed call is logged, and the next hour tries again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

export type RecheckClock = {
  failed: boolean;
  /** Schools worked through, and the cards raised, withdrawn, lapsed and offered back. */
  counts: { schools: number; raised: number; withdrawn: number; lapsed: number; offered_back: number } | null;
};

export async function runRecheckClock(db: Db): Promise<RecheckClock> {
  const done = await db.rpc("recheck_all");
  if (done.error) {
    console.error("[clock] re-checking covers failed:", done.error.code, done.error.message);
    return { failed: true, counts: null };
  }
  const d = (typeof done.data === "object" && done.data !== null && !Array.isArray(done.data) ? done.data : {}) as Record<string, unknown>;
  const n = (key: string) => (typeof d[key] === "number" ? (d[key] as number) : 0);
  return { failed: false, counts: { schools: n("schools"), raised: n("raised"), withdrawn: n("withdrawn"), lapsed: n("lapsed"), offered_back: n("offered_back") } };
}

export function recheckOutcome(r: RecheckClock): "ok" | "failed" {
  return r.failed ? "failed" : "ok";
}
