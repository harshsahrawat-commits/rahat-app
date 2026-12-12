/**
 * A leaver's working files on Rahat's clock (L7a of docs/leaving-plan.md;
 * migrations 20261201140000, 20261202160000 and 20261212030000): what
 * /api/clock runs each hour, as service_role. The day after a member of
 * staff's last day, each working file Rahat sorted to a part of her work goes
 * to whoever holds that part, each passage kept for another part becomes a
 * document of its own for that part's holder, and every other file passes to
 * the colleague the admin chose, else the next holder of her Class teacher
 * post, else the admin (documents_pass_on_leavers()). Then, each hour, sorted
 * files move on to whoever holds their part now, when that changed
 * (documents_follow_parts(); F-068).
 * Counts only, never a name. Nothing here throws: a failed call is logged,
 * and the next hour tries again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

/** People whose files one call passes on, or checks for a new holder; a backlog is caught up over several hours. */
export const LEAVERS_PER_CALL = 50;

export type LeaversClock = { failed: boolean; passed: number; moved: number };

export async function runLeaversClock(db: Db): Promise<LeaversClock> {
  let failed = false;
  const done = await db.rpc("documents_pass_on_leavers", { p_limit: LEAVERS_PER_CALL });
  if (done.error) {
    console.error("[clock] passing on leavers' files failed:", done.error.code, done.error.message);
    failed = true;
  }
  const followed = await db.rpc("documents_follow_parts", { p_limit: LEAVERS_PER_CALL });
  if (followed.error) {
    console.error("[clock] moving leavers' files to their parts' new holders failed:", followed.error.code, followed.error.message);
    failed = true;
  }
  return {
    failed,
    passed: !done.error && typeof done.data === "number" ? done.data : 0,
    moved: !followed.error && typeof followed.data === "number" ? followed.data : 0,
  };
}

export function leaversOutcome(r: LeaversClock): "ok" | "failed" {
  return r.failed ? "failed" : "ok";
}
