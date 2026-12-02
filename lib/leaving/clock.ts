/**
 * A leaver's working files on Rahat's clock (L7a of docs/leaving-plan.md;
 * migrations 20261201140000 and 20261202160000): what /api/clock runs each
 * hour, as service_role. The day after a member of staff's last day, her
 * working files pass to the colleague the admin chose, else the next holder
 * of her Class teacher post (Apply's colleague first, then whoever holds it
 * that day), else the admin (documents_pass_on_leavers()).
 * Counts only, never a name. Nothing here throws: a failed call is logged,
 * and the next hour tries again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

/** People whose files one call passes on; a backlog is caught up over several hours. */
export const LEAVERS_PER_CALL = 50;

export type LeaversClock = { failed: boolean; passed: number };

export async function runLeaversClock(db: Db): Promise<LeaversClock> {
  const done = await db.rpc("documents_pass_on_leavers", { p_limit: LEAVERS_PER_CALL });
  if (done.error) {
    console.error("[clock] passing on leavers' files failed:", done.error.code, done.error.message);
    return { failed: true, passed: 0 };
  }
  return { failed: false, passed: typeof done.data === "number" ? done.data : 0 };
}

export function leaversOutcome(r: LeaversClock): "ok" | "failed" {
  return r.failed ? "failed" : "ok";
}
