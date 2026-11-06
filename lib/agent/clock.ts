/**
 * Rahat's own records on Rahat's clock (the Rahat bar, pull request 7;
 * migration 20261104120000_rahat_records.sql, §10): what /api/clock runs for
 * the bar each hour, as service_role, after the Workspace's.
 *
 * One call, rahat_records_upkeep(), does it all in the database: a chat goes
 * 30 days after its last message (the owner's answer 9, 4 November 2026), a
 * step 30 days after it was taken and a card 30 days after it was decided; a
 * card nobody answered expires after 7 days; and a leaver's records go on
 * the day their diary does. Runs keep their numbers, for the school's cost.
 * A second call, rahat_reminders_upkeep() (migration
 * 20261106210000_rahat_reminders.sql, §5), removes a leaver's reminders on
 * that same day. Counts only, never a name or an id. Nothing here throws: a
 * failed call is logged, the other still runs, and the next hour tries again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

/** What one hour removed and expired, as the database counted it; `failed` when the call did not run. */
export type RahatClockCounts = { failed: boolean } & Record<string, number | boolean>;

const UPKEEP = [
  { fn: "rahat_records_upkeep", what: "Rahat's records upkeep" },
  { fn: "rahat_reminders_upkeep", what: "Rahat's reminders upkeep" },
] as const;

export async function runRahatClock(db: Db): Promise<RahatClockCounts> {
  const counts: RahatClockCounts = { failed: false };
  for (const { fn, what } of UPKEEP) {
    const done = await db.rpc(fn);
    if (done.error) {
      console.error(`[clock] ${what} failed:`, done.error.code, done.error.message);
      counts.failed = true;
      continue;
    }
    if (typeof done.data === "object" && done.data !== null && !Array.isArray(done.data)) {
      for (const [key, value] of Object.entries(done.data)) if (typeof value === "number") counts[key] = value;
    }
  }
  return counts;
}

export function rahatOutcome(counts: RahatClockCounts): "ok" | "failed" {
  return counts.failed ? "failed" : "ok";
}
